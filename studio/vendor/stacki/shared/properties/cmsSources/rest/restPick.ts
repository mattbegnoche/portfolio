import { assert } from '../../../core/assert';
import { err, ok, type Result } from '../../../core/result';
import { isUnsafeKey, REST_SOURCE_LIMITS } from './restLimits';

export type RestFieldKind = 'value' | 'list' | 'json';

export interface RestFieldPath {
  readonly key: string;
  readonly path: readonly string[];
  readonly kind: RestFieldKind;
}

export type PlainValue = string | number | boolean;
export type RestValue = PlainValue | readonly PlainValue[];

export interface RestRow {
  readonly id: string;
  readonly data: Readonly<Record<string, RestValue>>;
}

export interface RestRows {
  readonly rows: readonly RestRow[];
  readonly skipped: number;
  readonly capped: number;
}

export type ReplyProblem = 'too-deep' | 'not-json' | 'no-list';

export function parseReply(text: string): Result<unknown, ReplyProblem> {
  if (jsonDepthOf(text) > REST_SOURCE_LIMITS.jsonDepthMax) {
    return err('too-deep');
  }
  try {
    const value: unknown = JSON.parse(text);
    return ok(value);
  } catch {
    return err('not-json');
  }
}

export function jsonDepthOf(text: string): number {
  let depth = 0;
  let deepest = 0;
  let inString = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text.charCodeAt(index);
    if (inString) {
      if (char === 92) {
        index += 1;
      } else if (char === 34) {
        inString = false;
      }
    } else if (char === 34) {
      inString = true;
    } else if (char === 91 || char === 123) {
      depth += 1;
      deepest = Math.max(deepest, depth);
    } else if (char === 93 || char === 125) {
      depth -= 1;
    }
  }
  return deepest;
}

export function pathSegments(itemsPath: string): readonly string[] | undefined {
  if (itemsPath === '') {
    return [];
  }
  if (itemsPath.length > REST_SOURCE_LIMITS.pathCharsMax) {
    return undefined;
  }
  const segments = itemsPath.split('.');
  return segments.every(isReadableKey) ? segments : undefined;
}

export function isReadableKey(key: string): boolean {
  return key.length > 0 && key.length <= REST_SOURCE_LIMITS.keyCharsMax && /^[A-Za-z_$][\w$-]*$/.test(key) && !isUnsafeKey(key);
}

export function itemsAt(reply: unknown, itemsPath: string): readonly unknown[] | undefined {
  const segments = pathSegments(itemsPath);
  if (segments === undefined) {
    return undefined;
  }
  let node: unknown = reply;
  for (const segment of segments) {
    node = ownValue(node, segment);
  }
  return Array.isArray(node) ? node : undefined;
}

export function ownValue(node: unknown, key: string): unknown {
  if (typeof node !== 'object' || node === null || Array.isArray(node) || isUnsafeKey(key)) {
    return undefined;
  }
  return Object.prototype.hasOwnProperty.call(node, key) ? Reflect.get(node, key) : undefined;
}

export function pickFields(item: unknown, fields: readonly RestFieldPath[]): Readonly<Record<string, RestValue>> {
  const data: Record<string, RestValue> = {};
  for (const field of fields) {
    assert(!isUnsafeKey(field.key), 'pickFields: a field key is never a prototype key');
    assert(field.path.length >= 1, 'pickFields: a field has a path');
    assert(field.path.length <= REST_SOURCE_LIMITS.fieldPathSegmentsMax, 'pickFields: a field path is one or two keys');
    let value: unknown = item;
    for (const segment of field.path) {
      value = ownValue(value, segment);
    }
    const kept = keptValue(value, field.kind);
    if (kept !== undefined) {
      data[field.key] = kept;
    }
  }
  return data;
}

function keptValue(value: unknown, kind: RestFieldKind): RestValue | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  switch (kind) {
    case 'value':
      return plainValue(value);
    case 'list':
      return plainList(value);
    case 'json': {
      const text = JSON.stringify(value);
      return text.length <= REST_SOURCE_LIMITS.textCharsMax ? text : undefined;
    }
    default: {
      const exhaustive: never = kind;
      return exhaustive;
    }
  }
}

function plainValue(value: unknown): PlainValue | undefined {
  if (typeof value === 'string') {
    return value.length <= REST_SOURCE_LIMITS.textCharsMax ? value : undefined;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : undefined;
  }
  return typeof value === 'boolean' ? value : undefined;
}

function plainList(value: unknown): readonly PlainValue[] | undefined {
  if (!Array.isArray(value) || value.length > REST_SOURCE_LIMITS.listItemsMax) {
    return undefined;
  }
  const items: PlainValue[] = [];
  for (const each of value) {
    const plain = plainValue(each);
    if (plain === undefined) {
      return undefined;
    }
    items.push(plain);
  }
  return items;
}

export function restSlugOf(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
}

export function idOf(data: Readonly<Record<string, RestValue>>, idField: string): string | undefined {
  const value = Object.prototype.hasOwnProperty.call(data, idField) ? data[idField] : undefined;
  if (typeof value !== 'string' && typeof value !== 'number') {
    return undefined;
  }
  const slug = restSlugOf(String(value));
  return slug.length > 0 && slug.length <= REST_SOURCE_LIMITS.idCharsMax ? slug : undefined;
}

export function restRows(items: readonly unknown[], fields: readonly RestFieldPath[], idField: string): RestRows {
  const kept = items.slice(0, REST_SOURCE_LIMITS.itemsMax);
  const rows: RestRow[] = [];
  const seen = new Set<string>();
  let skipped = 0;
  for (const item of kept) {
    const data = pickFields(item, fields);
    const id = idOf(data, idField);
    if (id === undefined || seen.has(id)) {
      skipped += 1;
    } else {
      seen.add(id);
      rows.push({ id, data });
    }
  }
  assert(rows.length + skipped === kept.length, 'restRows: every kept item is a row or counted as left out');
  assert(rows.length <= REST_SOURCE_LIMITS.itemsMax, 'restRows: rows stay within the item bound');
  return { rows, skipped, capped: items.length - kept.length };
}
