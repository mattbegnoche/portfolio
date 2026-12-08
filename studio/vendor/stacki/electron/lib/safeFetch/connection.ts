import * as net from 'node:net';
import * as tls from 'node:tls';
import { assert } from '../../../shared/core/assert';
import { err, ok, type Result } from '../../../shared/core/result';
import type { FetchProblem } from '../../../shared/properties/safeFetch/fetchProblem';
import type { FetchTarget } from '../../../shared/properties/safeFetch/fetchTarget';
import { addressReach } from '../../../shared/properties/safeFetch/ipAddress';
import { problemOfNetworkError } from './networkErrors';
import { SAFE_FETCH_LIMITS } from './safeFetchLimits';

export interface ResolvedAddress {
  readonly address: string;
  readonly family: number;
}

export type Resolve = (hostname: string) => Promise<readonly ResolvedAddress[]>;

export type Dial = (address: string, port: number) => { readonly host: string; readonly port: number };

export interface ConnectionSeams {
  readonly resolve: Resolve;
  readonly dial: Dial;
  readonly ca: string | undefined;
}

export async function pinnedAddresses(target: FetchTarget, resolve: Resolve, signal: AbortSignal): Promise<Result<readonly string[], FetchProblem>> {
  if (target.hostKind !== 'name') {
    assert(addressReach(target.host) === (target.loopback ? 'loopback' : 'public'), 'pinnedAddresses: a literal host was checked');
    return ok([target.host]);
  }
  let answers: readonly ResolvedAddress[];
  try {
    answers = await abortable(resolve(target.host), signal);
  } catch (error: unknown) {
    return err(problemOfNetworkError(error, 'resolve'));
  }
  if (answers.length === 0 || answers.length > SAFE_FETCH_LIMITS.resolvedAddressesMax) {
    return err({ code: 'dns-failure' });
  }
  const wanted = target.loopback ? 'loopback' : 'public';
  for (const answer of answers) {
    if (addressReach(answer.address) !== wanted) {
      return err({ code: 'blocked-address' });
    }
  }
  return ok(answers.map((answer) => answer.address));
}

export async function openConnection(
  target: FetchTarget,
  addresses: readonly string[],
  seams: ConnectionSeams,
  signal: AbortSignal,
): Promise<Result<net.Socket, FetchProblem>> {
  assert(addresses.length > 0, 'openConnection: there is an address to try');
  let last: FetchProblem = { code: 'connect-failure' };
  for (const address of addresses.slice(0, SAFE_FETCH_LIMITS.addressesTriedMax)) {
    assert(addressReach(address) !== 'blocked', 'openConnection: only checked addresses are dialled');
    const attempt = await openConnectionTo(target, address, seams, signal);
    if (attempt.ok) {
      return attempt;
    }
    last = attempt.error;
    if (last.code !== 'connect-failure') {
      return attempt;
    }
  }
  return err(last);
}

function openConnectionTo(target: FetchTarget, address: string, seams: ConnectionSeams, signal: AbortSignal): Promise<Result<net.Socket, FetchProblem>> {
  const dialled = seams.dial(address, target.port);
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve(err({ code: 'timeout', timeoutMs: SAFE_FETCH_LIMITS.connectTimeoutMs }));
      return;
    }
    const socket = target.scheme === 'https' ? tls.connect(tlsOptions(target, dialled, seams.ca)) : net.connect({ host: dialled.host, port: dialled.port });
    const ready = target.scheme === 'https' ? 'secureConnect' : 'connect';
    const settle = (outcome: Result<net.Socket, FetchProblem>): void => {
      signal.removeEventListener('abort', onAbort);
      socket.removeListener(ready, onReady);
      socket.removeListener('error', onError);
      resolve(outcome);
    };
    const onReady = (): void => settle(ok(socket));
    const onError = (error: unknown): void => {
      socket.destroy();
      settle(err(problemOfNetworkError(error, 'connect')));
    };
    const onAbort = (): void => {
      socket.destroy();
      settle(err({ code: 'timeout', timeoutMs: SAFE_FETCH_LIMITS.connectTimeoutMs }));
    };
    signal.addEventListener('abort', onAbort, { once: true });
    socket.once(ready, onReady);
    socket.once('error', onError);
  });
}

function tlsOptions(target: FetchTarget, dialled: { readonly host: string; readonly port: number }, ca: string | undefined): tls.ConnectionOptions {
  const options: tls.ConnectionOptions = {
    host: dialled.host,
    port: dialled.port,
    rejectUnauthorized: true,
    minVersion: 'TLSv1.2',
    ALPNProtocols: ['http/1.1'],
    checkServerIdentity: (_dialledHost, certificate) => tls.checkServerIdentity(target.host, certificate),
  };
  const named = target.hostKind === 'name' ? { ...options, servername: target.host } : options;
  return ca === undefined ? named : { ...named, ca };
}

function abortable<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) {
    return Promise.reject(new DOMException('The operation was aborted', 'AbortError'));
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = (): void => reject(new DOMException('The operation was aborted', 'AbortError'));
    signal.addEventListener('abort', onAbort, { once: true });
    work.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener('abort', onAbort);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}
