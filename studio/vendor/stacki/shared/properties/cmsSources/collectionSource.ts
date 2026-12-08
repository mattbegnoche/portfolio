import { assert } from '../../core/assert';
import { isCmsSourceKind, sourceDescriptor, type CmsSourceKind } from './sourceKinds';

export const COLLECTION_SOURCE_LIMITS = {
  detailCharsMax: 300,
  urlCharsMax: 2048,
  rowsCountMax: 1_000_000,
} as const satisfies Record<string, number>;

export type ReadOnlyReason = 'web-source' | 'built-by-code' | 'differs-from-build' | 'parser-failed';
const REASONS: readonly ReadOnlyReason[] = ['web-source', 'built-by-code', 'differs-from-build', 'parser-failed'];

export type SourceAccess =
  | { readonly kind: 'edit' }
  | { readonly kind: 'read'; readonly reason: Exclude<ReadOnlyReason, 'parser-failed'> }
  | { readonly kind: 'read'; readonly reason: 'parser-failed'; readonly detail: string };

export interface CollectionSource {
  readonly kind: CmsSourceKind;
  readonly access: SourceAccess;
  readonly skippedRows: number;
  readonly addressField?: string | undefined;
  readonly web?: WebSourceInfo | undefined;
}

export interface WebSourceInfo {
  readonly url: string;
  readonly fetchedAtMs: number | undefined;
  readonly stale: boolean;
}

export function kindAccess(kind: CmsSourceKind): SourceAccess {
  const { capabilities } = sourceDescriptor(kind);
  if (capabilities.editable) {
    return { kind: 'edit' };
  }
  return { kind: 'read', reason: capabilities.refreshable ? 'web-source' : 'built-by-code' };
}

export function parseCollectionSource(input: unknown): CollectionSource {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw new Error('Expected a collection source.');
  }
  const value: Readonly<Record<string, unknown>> = Object.fromEntries(Object.entries(input));
  const kind = value['kind'];
  if (!isCmsSourceKind(kind)) {
    throw new Error('Unknown source kind.');
  }
  const skippedRows = value['skippedRows'];
  if (typeof skippedRows !== 'number' || !Number.isSafeInteger(skippedRows) || skippedRows < 0 || skippedRows > COLLECTION_SOURCE_LIMITS.rowsCountMax) {
    throw new Error('Invalid skipped row count.');
  }
  const access = parseAccess(value['access']);
  if (access.kind === 'edit' && !sourceDescriptor(kind).capabilities.editable) {
    throw new Error('A read-only source kind cannot be listed as editable.');
  }
  const addressField = value['addressField'];
  if (
    addressField !== undefined &&
    (typeof addressField !== 'string' || addressField.length === 0 || addressField.length > COLLECTION_SOURCE_LIMITS.detailCharsMax)
  ) {
    throw new Error('Invalid address field.');
  }
  const web = value['web'] === undefined ? undefined : parseWebInfo(value['web']);
  const parsed: CollectionSource = {
    kind,
    access,
    skippedRows,
    ...(addressField === undefined ? {} : { addressField }),
    ...(web === undefined ? {} : { web }),
  };
  assert(parsed.skippedRows <= COLLECTION_SOURCE_LIMITS.rowsCountMax, 'A parsed source keeps its bound');
  return parsed;
}

function parseWebInfo(input: unknown): WebSourceInfo {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw new Error('Expected a web source.');
  }
  const value: Readonly<Record<string, unknown>> = Object.fromEntries(Object.entries(input));
  const url = value['url'];
  const fetchedAtMs = value['fetchedAtMs'];
  if (typeof url !== 'string' || url.length > COLLECTION_SOURCE_LIMITS.urlCharsMax || !/^https:\/\//i.test(url)) {
    throw new Error('A web source has an https address.');
  }
  if (fetchedAtMs !== undefined && (typeof fetchedAtMs !== 'number' || !Number.isSafeInteger(fetchedAtMs) || fetchedAtMs <= 0)) {
    throw new Error('Invalid fetch time.');
  }
  const stale = value['stale'];
  if (typeof stale !== 'boolean') {
    throw new Error('Expected whether the rows are stale.');
  }
  return { url, fetchedAtMs, stale };
}

function parseAccess(input: unknown): SourceAccess {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw new Error('Expected a source access.');
  }
  const value: Readonly<Record<string, unknown>> = Object.fromEntries(Object.entries(input));
  if (value['kind'] === 'edit') {
    return { kind: 'edit' };
  }
  if (value['kind'] !== 'read') {
    throw new Error('Unknown source access.');
  }
  const reason = REASONS.find((candidate) => candidate === value['reason']);
  if (reason === undefined) {
    throw new Error('Unknown read-only reason.');
  }
  if (reason !== 'parser-failed') {
    return { kind: 'read', reason };
  }
  const detail = value['detail'];
  if (typeof detail !== 'string' || detail.length > COLLECTION_SOURCE_LIMITS.detailCharsMax) {
    throw new Error('Invalid parser failure.');
  }
  return { kind: 'read', reason, detail };
}
