import { assert } from '../../../core/assert';
import { isUnsafeKey, REST_SOURCE_LIMITS } from './restLimits';
import type { PlainValue, RestRow, RestValue } from './restPick';

export const REST_CACHE_FOLDER = '.stacki/preview/sources';

export interface RestSnapshot {
  readonly fetchedAtMs: number;
  readonly rows: readonly RestRow[];
  readonly skipped: number;
  readonly capped: number;
}

export interface RestCache extends RestSnapshot {
  readonly failedAtMs: number | undefined;
}

export function snapshotPathOf(collection: string): string {
  assert(/^[A-Za-z0-9_-]{1,128}$/.test(collection), 'snapshotPathOf: a collection name is a plain file name');
  return `src/data/${collection}.snapshot.json`;
}

export function cachePathOf(collection: string): string {
  assert(/^[A-Za-z0-9_-]{1,128}$/.test(collection), 'cachePathOf: a collection name is a plain file name');
  return `${REST_CACHE_FOLDER}/${collection}.json`;
}

export function snapshotText(snapshot: RestSnapshot): string {
  assert(Number.isSafeInteger(snapshot.fetchedAtMs), 'snapshotText: a fetch time is a whole number');
  assert(snapshot.rows.length <= REST_SOURCE_LIMITS.itemsMax, 'snapshotText: rows stay within the item bound');
  const body = {
    stacki: 1,
    kind: 'rest-api',
    fetchedAt: new Date(snapshot.fetchedAtMs).toISOString(),
    skipped: snapshot.skipped,
    capped: snapshot.capped,
    items: snapshot.rows.map((row) => ({ id: row.id, data: row.data })),
  };
  return `${JSON.stringify(body, undefined, 2)}\n`;
}

export function cacheText(cache: RestCache): string {
  const text = snapshotText(cache);
  if (cache.failedAtMs === undefined) {
    return text;
  }
  const parsed: unknown = JSON.parse(text);
  assert(typeof parsed === 'object', 'cacheText: the snapshot text is an object');
  assert(parsed !== null, 'cacheText: the snapshot text is not null');
  return `${JSON.stringify({ ...parsed, failedAt: new Date(cache.failedAtMs).toISOString() }, undefined, 2)}\n`;
}

export function parseRestSnapshot(text: string): RestCache | undefined {
  if (text.length > REST_SOURCE_LIMITS.snapshotBytesMax) {
    return undefined;
  }
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return undefined;
  }
  const top = plain(value);
  if (top === undefined || top['stacki'] !== 1 || top['kind'] !== 'rest-api') {
    return undefined;
  }
  const fetchedAtMs = timeOf(top['fetchedAt']);
  const items = top['items'];
  if (fetchedAtMs === undefined || !Array.isArray(items) || items.length > REST_SOURCE_LIMITS.itemsMax) {
    return undefined;
  }
  const rows: RestRow[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    const row = rowOf(item);
    if (row === undefined || seen.has(row.id)) {
      return undefined;
    }
    seen.add(row.id);
    rows.push(row);
  }
  const failedAt = top['failedAt'];
  const failedAtMs = failedAt === undefined ? undefined : timeOf(failedAt);
  if (failedAt !== undefined && failedAtMs === undefined) {
    return undefined;
  }
  return { fetchedAtMs, rows, skipped: countOf(top['skipped']), capped: countOf(top['capped']), failedAtMs };
}

function rowOf(input: unknown): RestRow | undefined {
  const item = plain(input);
  const id = item?.['id'];
  const data = plain(item?.['data']);
  if (typeof id !== 'string' || id.length === 0 || id.length > REST_SOURCE_LIMITS.idCharsMax || data === undefined) {
    return undefined;
  }
  const kept: Record<string, RestValue> = {};
  const keys = Object.keys(data);
  if (keys.length > REST_SOURCE_LIMITS.fieldsMax) {
    return undefined;
  }
  for (const key of keys) {
    const value = valueOf(Reflect.get(data, key));
    if (isUnsafeKey(key) || key.length > REST_SOURCE_LIMITS.keyCharsMax || value === undefined) {
      return undefined;
    }
    kept[key] = value;
  }
  return { id, data: kept };
}

function valueOf(input: unknown): RestValue | undefined {
  if (Array.isArray(input)) {
    if (input.length > REST_SOURCE_LIMITS.listItemsMax) {
      return undefined;
    }
    const items: PlainValue[] = [];
    for (const each of input) {
      const plainItem = plainValueOf(each);
      if (plainItem === undefined) {
        return undefined;
      }
      items.push(plainItem);
    }
    return items;
  }
  return plainValueOf(input);
}

function plainValueOf(input: unknown): PlainValue | undefined {
  if (typeof input === 'string') {
    return input.length <= REST_SOURCE_LIMITS.textCharsMax ? input : undefined;
  }
  if (typeof input === 'number') {
    return Number.isFinite(input) ? input : undefined;
  }
  return typeof input === 'boolean' ? input : undefined;
}

function plain(input: unknown): Readonly<Record<string, unknown>> | undefined {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return undefined;
  }
  return Object.fromEntries(Object.entries(input));
}

function timeOf(input: unknown): number | undefined {
  if (typeof input !== 'string' || input.length > 40) {
    return undefined;
  }
  const time = Date.parse(input);
  return Number.isSafeInteger(time) && time >= 0 ? time : undefined;
}

function countOf(input: unknown): number {
  return typeof input === 'number' && Number.isSafeInteger(input) && input >= 0 && input <= 1_000_000 ? input : 0;
}
