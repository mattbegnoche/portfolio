import { assert } from '../../../core/assert';
import { err, ok, type Result } from '../../../core/result';
import type { FetchProblemCode } from '../../safeFetch/fetchProblem';
import { parseFetchTarget } from '../../safeFetch/fetchTarget';

export const SHEET_LINK_LIMITS = {
  linkCharsMax: 2048,
  idCharsMin: 10,
  idCharsMax: 128,
  gidDigitsMax: 10,
} as const satisfies Record<string, number>;

export const GOOGLE_SHEETS_HOST = 'docs.google.com';

export type SheetLink =
  | {
      readonly kind: 'google-sheet';
      readonly spreadsheetId: string;
      readonly gid: string | undefined;
      readonly exportUrl: string;
      readonly openUrl: string;
    }
  | {
      readonly kind: 'google-published';
      readonly publishedId: string;
      readonly gid: string | undefined;
      readonly exportUrl: string;
      readonly openUrl: string;
    }
  | { readonly kind: 'csv-link'; readonly host: string; readonly exportUrl: string; readonly openUrl: string };

export const SHEET_LINK_PROBLEMS = [
  'empty',
  'too-long',
  'not-a-link',
  'not-https',
  'credentials',
  'private-address',
  'lookalike',
  'not-a-sheet',
  'unknown-sheet-link',
] as const;
export type SheetLinkProblem = (typeof SHEET_LINK_PROBLEMS)[number];

export function parseSheetLink(input: string): Result<SheetLink, SheetLinkProblem> {
  const textValue = input.trim();
  if (textValue.length === 0) {
    return err('empty');
  }
  if (textValue.length > SHEET_LINK_LIMITS.linkCharsMax) {
    return err('too-long');
  }
  const target = parseFetchTarget(textValue, 'public');
  if (!target.ok) {
    return err(targetProblem(target.error.code));
  }
  assert(target.value.scheme === 'https', 'A public link is https');
  const url = new URL(target.value.url);
  url.hash = new URL(textValue).hash;
  if (target.value.host === GOOGLE_SHEETS_HOST) {
    if (target.value.port !== 443) {
      return err('unknown-sheet-link');
    }
    return googleLink(url);
  }
  if (looksLikeSheets(target.value.host, url.pathname)) {
    return err('lookalike');
  }
  url.hash = '';
  const exportUrl = url.toString();
  if (exportUrl.length > SHEET_LINK_LIMITS.linkCharsMax) {
    return err('too-long');
  }
  return ok({ kind: 'csv-link', host: target.value.host, exportUrl, openUrl: exportUrl });
}

export function isGoogleLink(link: SheetLink): boolean {
  return link.kind === 'google-sheet' || link.kind === 'google-published';
}

export function sheetTabOf(link: SheetLink): string | undefined {
  return link.kind === 'csv-link' ? undefined : link.gid;
}


const SHARED_TAILS: readonly string[] = ['', 'edit', 'view', 'htmlview', 'preview', 'export', 'pubhtml', 'pub'];
const PUBLISHED_TAILS: readonly string[] = ['pubhtml', 'pub', 'pubchart'];

function googleLink(url: URL): Result<SheetLink, SheetLinkProblem> {
  const parts = url.pathname.split('/').filter((part) => part !== '');
  const [product, ...rest] = parts;
  if (product !== 'spreadsheets') {
    return err('not-a-sheet');
  }
  const path = rest[0] === 'u' && /^\d{1,2}$/.test(rest[1] ?? '') ? rest.slice(2) : rest;
  if (path[0] !== 'd') {
    return err('unknown-sheet-link');
  }
  const gid = gidOf(url);
  if (gid === 'bad') {
    return err('unknown-sheet-link');
  }
  if (path[1] === 'e') {
    return publishedLink(path.slice(2), gid);
  }
  const spreadsheetId = path[1] ?? '';
  const tail = path.slice(2);
  if (!isSheetId(spreadsheetId) || tail.length > 1 || !SHARED_TAILS.includes(tail[0] ?? '')) {
    return err('unknown-sheet-link');
  }
  const base = `https://${GOOGLE_SHEETS_HOST}/spreadsheets/d/${spreadsheetId}`;
  const exportUrl = gid === undefined ? `${base}/export?format=csv` : `${base}/export?format=csv&gid=${gid}`;
  const openUrl = gid === undefined ? `${base}/edit` : `${base}/edit#gid=${gid}`;
  return ok({ kind: 'google-sheet', spreadsheetId, gid, exportUrl, openUrl });
}

function publishedLink(rest: readonly string[], gid: string | undefined): Result<SheetLink, SheetLinkProblem> {
  const publishedId = rest[0] ?? '';
  const tail = rest.slice(1);
  if (!isSheetId(publishedId) || tail.length !== 1 || !PUBLISHED_TAILS.includes(tail[0] ?? '')) {
    return err('unknown-sheet-link');
  }
  const base = `https://${GOOGLE_SHEETS_HOST}/spreadsheets/d/e/${publishedId}`;
  const exportUrl = gid === undefined ? `${base}/pub?output=csv` : `${base}/pub?gid=${gid}&single=true&output=csv`;
  const openUrl = gid === undefined ? `${base}/pubhtml` : `${base}/pubhtml?gid=${gid}&single=true`;
  return ok({ kind: 'google-published', publishedId, gid, exportUrl, openUrl });
}

function gidOf(url: URL): string | undefined | 'bad' {
  const fromHash = new URLSearchParams(url.hash.replace(/^#/, '')).get('gid') ?? undefined;
  const fromQuery = url.searchParams.getAll('gid');
  if (fromQuery.length > 1) {
    return 'bad';
  }
  const [query] = fromQuery;
  if (fromHash !== undefined && query !== undefined && fromHash !== query) {
    return 'bad';
  }
  const gid = fromHash ?? query;
  if (gid === undefined) {
    return undefined;
  }
  const pattern = new RegExp(`^\\d{1,${SHEET_LINK_LIMITS.gidDigitsMax}}$`);
  return pattern.test(gid) ? gid : 'bad';
}

function isSheetId(value: string): boolean {
  if (value.length < SHEET_LINK_LIMITS.idCharsMin || value.length > SHEET_LINK_LIMITS.idCharsMax) {
    return false;
  }
  return /^[A-Za-z0-9_-]+$/.test(value);
}

function looksLikeSheets(host: string, pathname: string): boolean {
  if (!/(^|\/)spreadsheets\//.test(pathname)) {
    return false;
  }
  return /google|goog1e|gooogle/i.test(host);
}

function targetProblem(code: FetchProblemCode): SheetLinkProblem {
  switch (code) {
    case 'blocked-scheme':
      return 'not-https';
    case 'credentials-in-address':
      return 'credentials';
    case 'blocked-address':
    case 'blocked-port':
      return 'private-address';
    case 'bad-address':
    case 'bad-content-type':
    case 'bad-header':
    case 'bad-redirect':
    case 'bad-response':
    case 'busy':
    case 'connect-failure':
    case 'dns-failure':
    case 'http-status':
    case 'rate-limited':
    case 'timeout':
    case 'tls-failure':
    case 'too-large':
    case 'too-many-redirects':
      return 'not-a-link';
    default: {
      const exhaustive: never = code;
      return exhaustive;
    }
  }
}
