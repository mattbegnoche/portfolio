import { assert } from '../../core/assert';
import { described, type Described } from '../i18n/messageRef';

export const FETCH_PROBLEM_CODES = [
  'bad-address',
  'bad-content-type',
  'bad-header',
  'bad-redirect',
  'bad-response',
  'blocked-address',
  'blocked-port',
  'blocked-scheme',
  'busy',
  'connect-failure',
  'credentials-in-address',
  'dns-failure',
  'http-status',
  'rate-limited',
  'timeout',
  'tls-failure',
  'too-large',
  'too-many-redirects',
] as const;
export type FetchProblemCode = (typeof FETCH_PROBLEM_CODES)[number];

export type ReceivedContent = 'web-page' | 'other';

type PlainCode = Exclude<FetchProblemCode, 'bad-content-type' | 'http-status' | 'timeout' | 'too-large'>;

export type FetchProblem =
  | { readonly code: PlainCode }
  | { readonly code: 'bad-content-type'; readonly received: ReceivedContent }
  | { readonly code: 'http-status'; readonly status: number }
  | { readonly code: 'timeout'; readonly timeoutMs: number }
  | { readonly code: 'too-large'; readonly bytesMax: number };

export function describeFetchProblem(problem: FetchProblem): Described {
  switch (problem.code) {
    case 'bad-address':
      return described('safeFetch.badAddress');
    case 'bad-content-type':
      return problem.received === 'web-page' ? described('safeFetch.badContentType.webPage') : described('safeFetch.badContentType.other');
    case 'bad-header':
      return described('safeFetch.badHeader');
    case 'bad-redirect':
      return described('safeFetch.badRedirect');
    case 'bad-response':
      return described('safeFetch.badResponse');
    case 'blocked-address':
      return described('safeFetch.blockedAddress');
    case 'blocked-port':
      return described('safeFetch.blockedPort');
    case 'blocked-scheme':
      return described('safeFetch.blockedScheme');
    case 'busy':
      return described('safeFetch.busy');
    case 'connect-failure':
      return described('safeFetch.connectFailure');
    case 'credentials-in-address':
      return described('safeFetch.credentialsInAddress');
    case 'dns-failure':
      return described('safeFetch.dnsFailure');
    case 'http-status':
      assert(Number.isSafeInteger(problem.status), 'describeFetchProblem: a status is an integer');
      return described('safeFetch.httpStatus', { status: problem.status });
    case 'rate-limited':
      return described('safeFetch.rateLimited');
    case 'timeout':
      assert(problem.timeoutMs > 0, 'describeFetchProblem: a timeout is positive');
      return described('safeFetch.timeout', { seconds: Math.ceil(problem.timeoutMs / 1000) });
    case 'tls-failure':
      return described('safeFetch.tlsFailure');
    case 'too-large':
      assert(problem.bytesMax > 0, 'describeFetchProblem: a size bound is positive');
      return described('safeFetch.tooLarge', { size: sizeLabel(problem.bytesMax) });
    case 'too-many-redirects':
      return described('safeFetch.tooManyRedirects');
    default: {
      const exhaustive: never = problem;
      return exhaustive;
    }
  }
}

export function sizeLabel(bytes: number): string {
  assert(Number.isSafeInteger(bytes), 'sizeLabel: bytes are an integer');
  assert(bytes > 0, 'sizeLabel: bytes are positive');
  const megabyte = 1024 * 1024;
  if (bytes >= megabyte) {
    return `${Math.ceil(bytes / megabyte)} MB`;
  }
  return `${Math.ceil(bytes / 1024)} KB`;
}
