import { timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Duplex } from 'node:stream';
import { assert } from '../../shared/core/assert';
import { PREVIEW_KEY_COOKIE, PREVIEW_KEY_ENV, PREVIEW_KEY_PARAM, toPreviewKey, type PreviewKey } from '../../shared/ipc/devNetwork';

export const LOOPBACK_ONLY_PREFIXES = ['/__avb', '/studio', '/__open-in-editor'] as const;

const HEADER_CHARS_MAX = 512;
const COOKIE_HEADER_CHARS_MAX = 8192;
const COOKIES_MAX = 64;

const SERVER_KEY = previewKeyOf(process.env[PREVIEW_KEY_ENV]);

export function isLoopbackAddress(remote: string | undefined): boolean {
  if (remote === undefined) {
    return false;
  }
  const address = remote.toLowerCase();
  if (address === '::1' || address === '0:0:0:0:0:0:0:1') {
    return true;
  }
  const mapped = address.startsWith('::ffff:') ? address.slice('::ffff:'.length) : address;
  return /^127\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.test(mapped);
}

export function isLoopbackHost(host: string | undefined): boolean {
  if (host === undefined || host.length === 0 || host.length > HEADER_CHARS_MAX) {
    return false;
  }
  const hostname = hostnameOf(host.toLowerCase());
  if (hostname === 'localhost' || hostname.endsWith('.localhost')) {
    return true;
  }
  if (hostname === '[::1]') {
    return true;
  }
  return /^127\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.test(hostname);
}

export function isLoopbackOrigin(origin: string | undefined): boolean {
  if (origin === undefined) {
    return true;
  }
  if (origin.length > HEADER_CHARS_MAX) {
    return false;
  }
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
    return isLoopbackHost(parsed.host);
  }
  return false;
}

export function isLoopbackOnlyRoute(url: string | undefined): boolean {
  const path = (url ?? '/').split('?')[0] ?? '/';
  let decoded: string;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    return true;
  }
  const normalized = decoded.replace(/\/{2,}/g, '/').toLowerCase();
  return LOOPBACK_ONLY_PREFIXES.some((prefix) => normalized === prefix || normalized.startsWith(prefix + '/') || normalized.startsWith(prefix + '?'));
}

export type LoopbackVerdict =
  | { readonly kind: 'pass' }
  | { readonly kind: 'admit'; readonly location: string }
  | { readonly kind: 'refuse'; readonly reason: 'remote' | 'host' | 'origin' | 'key' };

export interface GuardedRequest {
  readonly url: string | undefined;
  readonly method: string | undefined;
  readonly remoteAddress: string | undefined;
  readonly host: string | undefined;
  readonly origin: string | undefined;
  readonly cookie: string | undefined;
  readonly key: PreviewKey | undefined;
}

export function judgeRequest(request: GuardedRequest): LoopbackVerdict {
  if (!isLoopbackOnlyRoute(request.url)) {
    return judgeSiteRequest(request);
  }
  if (!isLoopbackAddress(request.remoteAddress)) {
    return { kind: 'refuse', reason: 'remote' };
  }
  if (!isLoopbackHost(request.host)) {
    return { kind: 'refuse', reason: 'host' };
  }
  if (!isLoopbackOrigin(request.origin)) {
    return { kind: 'refuse', reason: 'origin' };
  }
  return { kind: 'pass' };
}

export function judgeSiteRequest(request: GuardedRequest): LoopbackVerdict {
  const key = request.key;
  if (key === undefined) {
    return { kind: 'pass' };
  }
  if (isLoopbackAddress(request.remoteAddress)) {
    return { kind: 'pass' };
  }
  const address = request.url ?? '/';
  if (!URL.canParse(address, 'http://preview.invalid')) {
    return { kind: 'refuse', reason: 'key' };
  }
  const url = new URL(address, 'http://preview.invalid');
  const given = url.searchParams.get(PREVIEW_KEY_PARAM) ?? undefined;
  if (given !== undefined && sameKey(given, key)) {
    if (request.method === 'GET' || request.method === 'HEAD') {
      url.searchParams.delete(PREVIEW_KEY_PARAM);
      const location = `${url.pathname.replace(/^\/+/, '/')}${url.search}`;
      assert(location.startsWith('/'), 'judgeSiteRequest: the redirect is a path');
      assert(!location.startsWith('//'), 'judgeSiteRequest: the redirect stays on this server');
      return { kind: 'admit', location };
    }
  }
  if (cookieKeys(request.cookie).some((value) => sameKey(value, key))) {
    return { kind: 'pass' };
  }
  return { kind: 'refuse', reason: 'key' };
}

export interface LoopbackGuard {
  readonly middleware: (request: IncomingMessage, response: ServerResponse, next: () => void) => void;
  readonly upgrade: (request: IncomingMessage, socket: Duplex) => void;
}

export function loopbackGuard(key: PreviewKey | undefined): LoopbackGuard {
  return {
    middleware: (request, response, next) => guardMiddleware(key, request, response, next),
    upgrade: (request, socket) => guardUpgrade(key, request, socket),
  };
}

export const SCAN_THE_CODE_PAGE =
  '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
  '<title>Scan the code</title><body style="font:17px/1.5 system-ui;padding:24px">' +
  '<h1 style="font-size:22px">Scan the code to open this site</h1>' +
  '<p>On your computer, open Phone preview in Stacki and scan its QR code with this device. Typing the address is not enough.</p>';

const SERVER_GUARD = loopbackGuard(SERVER_KEY);
export const loopbackGuardMiddleware = SERVER_GUARD.middleware;
export const loopbackGuardUpgrade = SERVER_GUARD.upgrade;

function guardMiddleware(key: PreviewKey | undefined, request: IncomingMessage, response: ServerResponse, next: () => void): void {
  const verdict = judgeRequest(guardedRequest(request, key));
  switch (verdict.kind) {
    case 'pass': {
      next();
      return;
    }
    case 'admit': {
      assert(key !== undefined, 'loopbackGuardMiddleware: only a server with a key admits');
      response.writeHead(303, {
        location: verdict.location,
        'set-cookie': `${PREVIEW_KEY_COOKIE}=${key}; Path=/; HttpOnly; SameSite=Lax`,
        'cache-control': 'no-store',
      });
      response.end();
      return;
    }
    case 'refuse': {
      if (verdict.reason === 'key') {
        response.writeHead(403, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
        response.end(SCAN_THE_CODE_PAGE);
        return;
      }
      response.writeHead(403, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
      response.end('Forbidden');
      return;
    }
    default: {
      const exhaustive: never = verdict;
      return exhaustive;
    }
  }
}

function guardUpgrade(key: PreviewKey | undefined, request: IncomingMessage, socket: Duplex): void {
  const verdict = judgeSiteRequest(guardedRequest(request, key));
  if (verdict.kind === 'pass') {
    return;
  }
  socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
  socket.destroy();
}

function guardedRequest(request: IncomingMessage, key: PreviewKey | undefined): GuardedRequest {
  return {
    url: request.url,
    method: request.method,
    remoteAddress: request.socket.remoteAddress,
    host: headerText(request.headers.host),
    origin: headerText(request.headers.origin),
    cookie: headerText(request.headers.cookie),
    key,
  };
}

export function cookieKeys(header: string | undefined): readonly string[] {
  if (header === undefined || header.length > COOKIE_HEADER_CHARS_MAX) {
    return [];
  }
  const values: string[] = [];
  for (const pair of header.split(';').slice(0, COOKIES_MAX)) {
    const equals = pair.indexOf('=');
    if (equals !== -1 && pair.slice(0, equals).trim() === PREVIEW_KEY_COOKIE) {
      values.push(pair.slice(equals + 1).trim());
    }
  }
  assert(values.length <= COOKIES_MAX, 'cookieKeys: bounded by the cookies read');
  return values;
}

function sameKey(given: string, key: PreviewKey): boolean {
  const left = Buffer.from(given);
  const right = Buffer.from(key);
  if (left.byteLength !== right.byteLength) {
    return false;
  }
  return timingSafeEqual(left, right);
}

function previewKeyOf(value: string | undefined): PreviewKey | undefined {
  return value === undefined || value === '' ? undefined : toPreviewKey(value);
}

function headerText(value: string | readonly string[] | undefined): string | undefined {
  if (typeof value === 'string') {
    return value;
  }
  return value?.[0];
}

function hostnameOf(host: string): string {
  if (host.startsWith('[')) {
    const end = host.indexOf(']');
    return end === -1 ? host : host.slice(0, end + 1);
  }
  const colon = host.indexOf(':');
  return colon === -1 ? host : host.slice(0, colon);
}
