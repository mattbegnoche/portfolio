import * as dns from 'node:dns';
import { assert } from '../../../shared/core/assert';
import { err, ok, type Result } from '../../../shared/core/result';
import { judgeContent, mediaTypeOf, SNIFF_BYTES_MAX, type ContentKind } from '../../../shared/properties/safeFetch/contentKinds';
import { parseSecretHeaders, type SecretHeader, type SecretHeaderInput } from '../../../shared/properties/safeFetch/fetchHeaders';
import type { FetchProblem } from '../../../shared/properties/safeFetch/fetchProblem';
import {
  isSameOrigin,
  parseFetchTarget,
  type FetchReach,
  type FetchTarget,
  type ValidatedHost,
  type ValidatedUrl,
} from '../../../shared/properties/safeFetch/fetchTarget';
import { Admission, type AdmissionLimits } from './admission';
import { openConnection, pinnedAddresses, type ConnectionSeams, type Dial, type Resolve } from './connection';
import { hopHeaders, sendHop } from './hop';
import { readResponseBody, type BodyPlan } from './responseBody';
import { SAFE_FETCH_LIMITS } from './safeFetchLimits';
import type * as http from 'node:http';

export interface SafeFetchRequestInput {
  readonly url: string;
  readonly expect: ContentKind;
  readonly redirects: 'follow' | 'report';
  readonly statuses: 'success' | 'any';
  readonly body: BodyPlan;
  readonly secretHeaders: readonly SecretHeaderInput[];
  readonly reach: FetchReach;
  readonly timeoutMs: number;
  readonly postJson?: Uint8Array | undefined;
}

export interface SafeResponse {
  readonly status: number;
  readonly url: ValidatedUrl;
  readonly host: ValidatedHost;
  readonly mediaType: string | undefined;
  readonly location: string | undefined;
  readonly body: Uint8Array;
  readonly truncated: boolean;
  readonly redirectCount: number;
}

export type SafeFetch = (request: SafeFetchRequestInput) => Promise<Result<SafeResponse, FetchProblem>>;

export type SafeFetchEvent =
  | { readonly kind: 'problem'; readonly code: FetchProblem['code']; readonly host: string | undefined }
  | { readonly kind: 'redirect'; readonly fromHost: string; readonly toHost: string }
  | { readonly kind: 'done'; readonly host: string; readonly status: number; readonly redirectCount: number };

export interface SafeFetchSeams {
  readonly resolve: Resolve;
  readonly dial: Dial;
  readonly ca: string | undefined;
  readonly log: (event: SafeFetchEvent) => void;
  readonly loopbackAllowed: boolean;
  readonly admission: AdmissionLimits;
  readonly now: () => number;
}

export type FetchEnvironment = { readonly kind: 'production' } | { readonly kind: 'test'; readonly seams: SafeFetchSeams };

const ERROR_BODY_BYTES_MAX = 64 * 1024;
const LOCATION_CHARS_MAX = 512;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
export const TEST_SEAMS_VARIABLE = 'STACKI_SAFE_FETCH_TEST_SEAMS';

export function createSafeFetcher(environment: FetchEnvironment): SafeFetch {
  const seams = environment.kind === 'production' ? productionSeams() : testSeams(environment.seams);
  const admission = new Admission(seams.admission, seams.now);
  return async (request) => {
    const outcome = await safeFetchRequest(request, seams, admission);
    if (!outcome.ok) {
      seams.log({ kind: 'problem', code: outcome.error.code, host: hostForLog(request.url) });
    }
    return outcome;
  };
}

function productionSeams(): SafeFetchSeams {
  return {
    resolve: (hostname) => dns.promises.lookup(hostname, { all: true, verbatim: true }),
    dial: (address, port) => ({ host: address, port }),
    ca: undefined,
    log: (event) => {
      if (event.kind === 'problem') {
        console.warn(`[safeFetch] ${event.code}${event.host === undefined ? '' : ` ${event.host}`}`);
      }
    },
    loopbackAllowed: process.versions['electron'] !== undefined,
    admission: SAFE_FETCH_LIMITS,
    now: Date.now,
  };
}

function testSeams(seams: SafeFetchSeams): SafeFetchSeams {
  assert(process.env[TEST_SEAMS_VARIABLE] === '1', `createSafeFetcher: test seams need ${TEST_SEAMS_VARIABLE}=1`);
  assert(process.versions['electron'] === undefined, 'createSafeFetcher: test seams never run inside the app');
  return seams;
}

async function safeFetchRequest(request: SafeFetchRequestInput, seams: SafeFetchSeams, admission: Admission): Promise<Result<SafeResponse, FetchProblem>> {
  assertRequestBounds(request);
  const reach: FetchReach = seams.loopbackAllowed ? request.reach : 'public';
  const first = parseFetchTarget(request.url.trim(), reach);
  if (!first.ok) {
    return first;
  }
  const secrets = parseSecretHeaders(request.secretHeaders);
  if (!secrets.ok) {
    return secrets;
  }
  const deadline = AbortSignal.timeout(request.timeoutMs);
  const slot = await admission.acquire(first.value.host, deadline);
  if (!slot.ok) {
    return err(slot.error === 'timeout' ? { code: 'timeout', timeoutMs: request.timeoutMs } : { code: slot.error });
  }
  try {
    const outcome = await followHops(first.value, secrets.value, request, seams, deadline);
    if (!outcome.ok && outcome.error.code === 'timeout' && deadline.aborted) {
      return err({ code: 'timeout', timeoutMs: request.timeoutMs });
    }
    return outcome;
  } finally {
    slot.value();
  }
}

function assertRequestBounds(request: SafeFetchRequestInput): void {
  assert(Number.isSafeInteger(request.body.bytesMax), 'safeFetch: body.bytesMax is a whole number');
  assert(request.body.bytesMax > 0, 'safeFetch: body.bytesMax is positive');
  assert(request.body.bytesMax <= SAFE_FETCH_LIMITS.bodyBytesMax, 'safeFetch: body.bytesMax is within the module limit');
  assert(request.timeoutMs >= SAFE_FETCH_LIMITS.totalTimeoutMsMin, 'safeFetch: timeoutMs is at least the minimum');
  assert(request.timeoutMs <= SAFE_FETCH_LIMITS.totalTimeoutMs, 'safeFetch: timeoutMs is within the module limit');
  if (request.postJson !== undefined) {
    assert(request.redirects === 'report', 'safeFetch: a POST never follows a redirect');
    assert(request.postJson.byteLength <= SAFE_FETCH_LIMITS.postBodyBytesMax, 'safeFetch: a POST body is within the module limit');
  }
}

async function followHops(
  first: FetchTarget,
  secrets: readonly SecretHeader[],
  request: SafeFetchRequestInput,
  seams: SafeFetchSeams,
  deadline: AbortSignal,
): Promise<Result<SafeResponse, FetchProblem>> {
  let target = first;
  for (let hop = 0; hop <= SAFE_FETCH_LIMITS.redirectsMax; hop += 1) {
    assert(hop === 0 || secrets.length === 0 || isSameOrigin(target, first), 'followHops: secrets stay on their own site');
    assert(hop === 0 || request.postJson === undefined, 'followHops: a POST body goes to the first site only');
    const sent = await openHop(target, secrets, request, seams, deadline);
    if (!sent.ok) {
      return sent;
    }
    const response = sent.value;
    const status = response.statusCode ?? 0;
    if (REDIRECT_STATUSES.has(status) && request.redirects === 'follow') {
      response.destroy();
      const next = nextHop(target, first, response.headers.location, secrets);
      if (!next.ok) {
        return next;
      }
      if (hop === SAFE_FETCH_LIMITS.redirectsMax) {
        return err({ code: 'too-many-redirects' });
      }
      seams.log({ kind: 'redirect', fromHost: target.host, toHost: next.value.host });
      target = next.value;
    } else {
      const finished = await finishHop(response, target, hop, request, deadline);
      if (finished.ok) {
        seams.log({ kind: 'done', host: target.host, status, redirectCount: hop });
      }
      return finished;
    }
  }
  return err({ code: 'too-many-redirects' });
}

async function openHop(
  target: FetchTarget,
  secrets: readonly SecretHeader[],
  request: Pick<SafeFetchRequestInput, 'expect' | 'postJson'>,
  seams: SafeFetchSeams,
  deadline: AbortSignal,
): Promise<Result<http.IncomingMessage, FetchProblem>> {
  const connectDeadline = AbortSignal.any([deadline, AbortSignal.timeout(SAFE_FETCH_LIMITS.connectTimeoutMs)]);
  const addresses = await pinnedAddresses(target, seams.resolve, connectDeadline);
  if (!addresses.ok) {
    return addresses;
  }
  const connection: ConnectionSeams = { resolve: seams.resolve, dial: seams.dial, ca: seams.ca };
  const socket = await openConnection(target, addresses.value, connection, connectDeadline);
  if (!socket.ok) {
    return socket;
  }
  const onDeadline = (): void => {
    socket.value.destroy();
  };
  deadline.addEventListener('abort', onDeadline, { once: true });
  socket.value.once('close', () => deadline.removeEventListener('abort', onDeadline));
  return sendHop(socket.value, target, hopHeaders(target, request.expect, secrets, request.postJson), request.postJson, deadline);
}

function nextHop(current: FetchTarget, first: FetchTarget, location: string | undefined, secrets: readonly SecretHeader[]): Result<FetchTarget, FetchProblem> {
  if (location === undefined || current.loopback) {
    return err({ code: 'bad-redirect' });
  }
  const next = parseFetchTarget(location, 'public', current);
  if (!next.ok) {
    const code = next.error.code;
    return code === 'blocked-address' || code === 'blocked-scheme' || code === 'blocked-port' ? next : err({ code: 'bad-redirect' });
  }
  if (secrets.length > 0 && !isSameOrigin(next.value, first)) {
    return err({ code: 'bad-redirect' });
  }
  return next;
}

async function finishHop(
  response: http.IncomingMessage,
  target: FetchTarget,
  redirectCount: number,
  request: SafeFetchRequestInput,
  deadline: AbortSignal,
): Promise<Result<SafeResponse, FetchProblem>> {
  const status = response.statusCode ?? 0;
  if (Math.floor(response.rawHeaders.length / 2) > SAFE_FETCH_LIMITS.responseHeadersMax || status < 100 || status > 599) {
    response.destroy();
    return err({ code: 'bad-response' });
  }
  const mediaType = mediaTypeOf(response.headers['content-type']);
  const base = { status, url: target.url, host: target.host, mediaType, redirectCount };
  if (REDIRECT_STATUSES.has(status)) {
    assert(request.redirects === 'report', 'finishHop: a followed redirect never finishes a hop');
    response.destroy();
    const location = response.headers.location?.slice(0, LOCATION_CHARS_MAX);
    return ok({ ...base, location, body: new Uint8Array(), truncated: false });
  }
  const success = status >= 200 && status < 300;
  if (!success) {
    if (request.statuses === 'success') {
      response.destroy();
      return err({ code: 'http-status', status });
    }
    const plan: BodyPlan = { mode: 'prefix', bytesMax: Math.min(ERROR_BODY_BYTES_MAX, request.body.bytesMax) };
    const read = await readResponseBody(response, plan, deadline);
    return read.ok ? ok({ ...base, location: undefined, body: read.value.bytes, truncated: read.value.truncated }) : read;
  }
  const read = await readResponseBody(response, request.body, deadline);
  if (!read.ok) {
    return read;
  }
  const verdict = judgeContent(request.expect, mediaType, read.value.bytes.subarray(0, SNIFF_BYTES_MAX));
  if (verdict.kind === 'refused') {
    return err({ code: 'bad-content-type', received: verdict.received });
  }
  return ok({ ...base, location: undefined, body: read.value.bytes, truncated: read.value.truncated });
}

function hostForLog(text: string): string | undefined {
  if (!URL.canParse(text.trim())) {
    return undefined;
  }
  return new URL(text.trim()).hostname.slice(0, 253);
}
