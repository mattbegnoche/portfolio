import { assert } from '../../../../shared/core/assert';
import { err, ok, type Result } from '../../../../shared/core/result';
import { GOOGLE_SHEETS_HOST, isGoogleLink, type SheetLink } from '../../../../shared/properties/cmsSources/sheet/sheetLink';
import { decodeCsvBytes } from '../../../../shared/properties/dataSources/csv/csvDecode';
import type { CsvProblem } from '../../../../shared/properties/dataSources/csv/csvTypes';
import type { FetchProblem } from '../../../../shared/properties/safeFetch/fetchProblem';
import { SAFE_FETCH_LIMITS, type SafeFetch } from '../../../lib/safeFetch/safeFetch';

export const SHEET_FETCH_LIMITS = {
  bodyBytesMax: 8 * 1024 * 1024,
  timeoutMs: 15_000,
  redirectsMax: 3,
} as const satisfies Record<string, number>;

export type SheetFetchProblem =
  | { readonly kind: 'not-shared' }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'web-page' }
  | { readonly kind: 'moved-away' }
  | { readonly kind: 'csv'; readonly problem: CsvProblem }
  | { readonly kind: 'fetch'; readonly problem: FetchProblem };

export interface FetchedSheet {
  readonly text: string;
  readonly fetchedAtMs: number;
}

export function sheetHostAllowed(host: string, linkHost: string): boolean {
  if (host === linkHost) {
    return true;
  }
  return linkHost === GOOGLE_SHEETS_HOST && (host === GOOGLE_SHEETS_HOST || host.endsWith('.googleusercontent.com'));
}

export async function fetchSheetText(fetcher: SafeFetch, link: SheetLink, now: () => number): Promise<Result<FetchedSheet, SheetFetchProblem>> {
  const google = isGoogleLink(link);
  const first = new URL(link.exportUrl);
  const deadlineMs = now() + SHEET_FETCH_LIMITS.timeoutMs;
  let hop = first;
  for (let redirects = 0; redirects <= SHEET_FETCH_LIMITS.redirectsMax; redirects += 1) {
    if (!sheetHostAllowed(hop.hostname, first.hostname)) {
      return err(google && hop.hostname.endsWith('.google.com') ? { kind: 'not-shared' } : { kind: 'moved-away' });
    }
    const remainingMs = deadlineMs - now();
    if (remainingMs < SAFE_FETCH_LIMITS.totalTimeoutMsMin) {
      return err({ kind: 'fetch', problem: { code: 'timeout', timeoutMs: SHEET_FETCH_LIMITS.timeoutMs } });
    }
    const reply = await fetcher({
      url: hop.toString(),
      expect: 'csv',
      redirects: 'report',
      statuses: 'any',
      body: { mode: 'whole', bytesMax: SHEET_FETCH_LIMITS.bodyBytesMax },
      secretHeaders: [],
      reach: 'public',
      timeoutMs: Math.min(remainingMs, SAFE_FETCH_LIMITS.totalTimeoutMs),
    });
    if (!reply.ok) {
      return err(fetchProblem(reply.error, { google }));
    }
    const { status, location } = reply.value;
    if (status >= 300 && status < 400 && location !== undefined) {
      hop = new URL(location, hop);
      continue;
    }
    if (status < 200 || status >= 300) {
      return err(statusProblem(status, { google }));
    }
    if (reply.value.mediaType === 'text/html') {
      return err(google ? { kind: 'not-shared' } : { kind: 'web-page' });
    }
    const text = decodeCsvBytes(reply.value.body);
    if (!text.ok) {
      return err({ kind: 'csv', problem: text.error });
    }
    assert(text.value.length <= SHEET_FETCH_LIMITS.bodyBytesMax, 'A fetched sheet stays within its bound');
    return ok({ text: text.value, fetchedAtMs: now() });
  }
  return err({ kind: 'fetch', problem: { code: 'too-many-redirects' } });
}

function fetchProblem(problem: FetchProblem, link: { readonly google: boolean }): SheetFetchProblem {
  if (problem.code === 'bad-content-type' && problem.received === 'web-page') {
    return link.google ? { kind: 'not-shared' } : { kind: 'web-page' };
  }
  return { kind: 'fetch', problem };
}

function statusProblem(status: number, link: { readonly google: boolean }): SheetFetchProblem {
  if (link.google) {
    if (status === 401 || status === 403) {
      return { kind: 'not-shared' };
    }
    if (status === 404) {
      return { kind: 'not-found' };
    }
  }
  return { kind: 'fetch', problem: { code: 'http-status', status } };
}
