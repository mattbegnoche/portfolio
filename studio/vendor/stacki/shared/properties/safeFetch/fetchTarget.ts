import { assert } from '../../core/assert';
import type { Brand } from '../../core/brand';
import { err, ok, type Result } from '../../core/result';
import type { FetchProblem } from './fetchProblem';
import { addressReach, parseIPv4, parseIPv6 } from './ipAddress';

export const FETCH_TARGET_LIMITS = {
  urlCharsMax: 4096,
  hostCharsMax: 253,
  labelCharsMax: 63,
  portMin: 1024,
  portMax: 65_535,
} as const satisfies Record<string, number>;

export type ValidatedUrl = Brand<string, 'ValidatedUrl'>;
export type ValidatedHost = Brand<string, 'ValidatedHost'>;

export type FetchReach = 'public' | 'public-or-loopback';

export type HostKind = 'name' | 'ipv4' | 'ipv6';

export interface FetchTarget {
  readonly url: ValidatedUrl;
  readonly host: ValidatedHost;
  readonly hostKind: HostKind;
  readonly port: number;
  readonly scheme: 'https' | 'http';
  readonly origin: string;
  readonly loopback: boolean;
}

const PRIVATE_NAME_SUFFIXES = ['localhost', 'local', 'internal', 'home.arpa', 'lan', 'intranet', 'corp', 'test', 'invalid', 'example', 'onion'] as const;
const LOOPBACK_NAME = 'localhost';
const LABEL = /^(?!-)[a-z0-9_-]{1,63}(?<!-)$/;
const DEFAULT_PORT = { https: 443, http: 80 } as const;

export function parseFetchTarget(text: string, reach: FetchReach, base?: FetchTarget): Result<FetchTarget, FetchProblem> {
  if (text.length === 0 || text.length > FETCH_TARGET_LIMITS.urlCharsMax) {
    return err({ code: 'bad-address' });
  }
  if (/[\u0000- \u007f\\]/.test(text)) {
    return err({ code: 'bad-address' });
  }
  if (!URL.canParse(text, base?.url)) {
    return err({ code: 'bad-address' });
  }
  const url = new URL(text, base?.url);
  const scheme = schemeOf(url.protocol);
  if (scheme === undefined) {
    return err({ code: 'blocked-scheme' });
  }
  if (url.username !== '' || url.password !== '' || authorityOf(text).includes('@')) {
    return err({ code: 'credentials-in-address' });
  }
  const host = hostOf(url.hostname);
  if (host.kind === 'bad') {
    return host.problem === 'blocked' ? err({ code: 'blocked-address' }) : err({ code: 'bad-address' });
  }
  const port = url.port === '' ? DEFAULT_PORT[scheme] : Number.parseInt(url.port, 10);
  assert(Number.isSafeInteger(port), 'parseFetchTarget: the URL parser gives a numeric port');
  const loopback = host.reach === 'loopback';
  if (loopback) {
    if (reach === 'public') {
      return err({ code: 'blocked-address' });
    }
  } else if (scheme !== 'https') {
    return err({ code: 'blocked-scheme' });
  } else if (port !== DEFAULT_PORT.https && port < FETCH_TARGET_LIMITS.portMin) {
    return err({ code: 'blocked-port' });
  }
  url.hash = '';
  return ok(fetchTargetOf(url, { host: host.ascii, hostKind: host.hostKind, port, scheme, loopback }));
}

export function isSameOrigin(left: FetchTarget, right: FetchTarget): boolean {
  return left.origin === right.origin;
}

function fetchTargetOf(url: URL, parts: Omit<FetchTarget, 'url' | 'origin' | 'host'> & { readonly host: string }): FetchTarget {
  assert(url.username === '', 'fetchTargetOf: no user name');
  assert(url.password === '', 'fetchTargetOf: no password');
  assert(parts.scheme === 'https' || parts.loopback, 'fetchTargetOf: http only to this computer');
  const host = parts.host as ValidatedHost;
  return {
    url: url.href as ValidatedUrl,
    host,
    hostKind: parts.hostKind,
    port: parts.port,
    scheme: parts.scheme,
    origin: `${parts.scheme}://${parts.hostKind === 'ipv6' ? `[${host}]` : host}:${parts.port}`,
    loopback: parts.loopback,
  };
}

function schemeOf(protocol: string): 'https' | 'http' | undefined {
  if (protocol === 'https:') {
    return 'https';
  }
  return protocol === 'http:' ? 'http' : undefined;
}

function authorityOf(text: string): string {
  const start = text.indexOf('//');
  if (start < 0) {
    return '';
  }
  const rest = text.slice(start + 2);
  const end = rest.search(/[/?#]/);
  return end < 0 ? rest : rest.slice(0, end);
}

type HostCheck =
  | { readonly kind: 'ok'; readonly ascii: string; readonly hostKind: HostKind; readonly reach: 'public' | 'loopback' }
  | { readonly kind: 'bad'; readonly problem: 'blocked' | 'malformed' };

function hostOf(hostname: string): HostCheck {
  if (hostname.startsWith('[')) {
    const literal = hostname.slice(1, -1);
    if (parseIPv6(literal) === undefined) {
      return { kind: 'bad', problem: 'malformed' };
    }
    return literalOf(literal, 'ipv6');
  }
  if (parseIPv4(hostname) !== undefined) {
    return literalOf(hostname, 'ipv4');
  }
  const name = hostname.endsWith('.') ? hostname.slice(0, -1) : hostname;
  if (name.length === 0 || name.length > FETCH_TARGET_LIMITS.hostCharsMax) {
    return { kind: 'bad', problem: 'malformed' };
  }
  const labels = name.split('.');
  if (!labels.every((label) => LABEL.test(label))) {
    return { kind: 'bad', problem: 'malformed' };
  }
  if (name === LOOPBACK_NAME) {
    return { kind: 'ok', ascii: name, hostKind: 'name', reach: 'loopback' };
  }
  if (labels.length < 2) {
    return { kind: 'bad', problem: 'blocked' };
  }
  const last = labels.at(-1) ?? '';
  const lastTwo = labels.slice(-2).join('.');
  if (PRIVATE_NAME_SUFFIXES.some((suffix) => suffix === last || suffix === lastTwo)) {
    return { kind: 'bad', problem: 'blocked' };
  }
  return { kind: 'ok', ascii: name, hostKind: 'name', reach: 'public' };
}

function literalOf(address: string, hostKind: 'ipv4' | 'ipv6'): HostCheck {
  const reach = addressReach(address);
  if (reach === 'blocked') {
    return { kind: 'bad', problem: 'blocked' };
  }
  return { kind: 'ok', ascii: address, hostKind, reach };
}
