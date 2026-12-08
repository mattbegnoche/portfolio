
import { assert } from '../../../shared/core/assert';
import { toArray, toRecord } from '../../../shared/core/record';
import { LIMITS } from '../../../shared/core/limits';

export const SPREAD_LIMITS = {
  depthMax: 12,
  entriesMax: 256,
  stepsMax: 4000,
} as const;

export type Presence = 'always' | 'maybe';

export interface Member {
  readonly presence: Presence;
  readonly value: Value;
}

export type Literal = string | number | boolean | undefined;

export type Value =
  | { readonly kind: 'primitive'; readonly value: Literal; readonly varies: boolean }
  | { readonly kind: 'object'; readonly members: ReadonlyMap<string, Member>; readonly open: boolean; readonly varies: boolean }
  | { readonly kind: 'array'; readonly items: readonly Value[]; readonly complete: boolean; readonly varies: boolean }
  | { readonly kind: 'asset'; readonly name: string; readonly varies: boolean }
  | { readonly kind: 'unknown' };

export const UNKNOWN: Value = { kind: 'unknown' };

export function primitive(value: Literal): Value {
  return { kind: 'primitive', value, varies: false };
}

export function objectValue(members: ReadonlyMap<string, Member>, options: { readonly open: boolean; readonly varies?: boolean }): Value {
  return { kind: 'object', members, open: options.open, varies: options.varies ?? false };
}

export function varying(value: Value): Value {
  return value.kind === 'unknown' || value.varies ? value : { ...value, varies: true };
}

export function memberOf(value: Value, key: string): Value {
  if (value.kind === 'array' && /^\d+$/.test(key)) {
    const item = value.items[Number(key)];
    const found = item ?? (value.complete ? primitive(undefined) : UNKNOWN);
    return value.varies ? varying(found) : found;
  }
  if (value.kind !== 'object') {
    return UNKNOWN;
  }
  const member = value.members.get(key);
  if (member === undefined) {
    const absent = value.varies ? varying(primitive(undefined)) : primitive(undefined);
    return value.open ? UNKNOWN : absent;
  }
  if (member.presence === 'maybe') {
    return UNKNOWN;
  }
  return value.varies ? varying(member.value) : member.value;
}

export function truthiness(value: Value): boolean | undefined {
  switch (value.kind) {
    case 'primitive':
      return value.varies ? undefined : Boolean(value.value);
    case 'object':
    case 'array':
    case 'asset':
      return value.varies ? undefined : true;
    case 'unknown':
      return undefined;
    default: {
      const exhaustive: never = value;
      return exhaustive;
    }
  }
}

export function either(left: Value, right: Value): Value {
  if (left.kind === 'primitive' && right.kind === 'primitive') {
    return left.value === right.value ? left : UNKNOWN;
  }
  const emptyLeft = passesNothing(left);
  const emptyRight = passesNothing(right);
  const first = emptyLeft ? objectValue(new Map(), { open: false }) : left;
  const second = emptyRight ? objectValue(new Map(), { open: false }) : right;
  if (first.kind !== 'object' || second.kind !== 'object') {
    return UNKNOWN;
  }
  const members = new Map<string, Member>();
  for (const key of new Set([...first.members.keys(), ...second.members.keys()])) {
    const one = first.members.get(key);
    const other = second.members.get(key);
    if (one !== undefined && other !== undefined) {
      const presence = one.presence === 'always' && other.presence === 'always' ? 'always' : 'maybe';
      members.set(key, { presence, value: sameValue(one.value, other.value) ? one.value : UNKNOWN });
    } else {
      const only = one ?? other;
      assert(only !== undefined, 'either: a key comes from one side');
      members.set(key, { presence: 'maybe', value: only.value });
    }
  }
  return objectValue(members, { open: first.open || second.open, varies: first.varies || second.varies });
}

function passesNothing(value: Value): boolean {
  return value.kind === 'primitive' && !value.value;
}

function sameValue(left: Value, right: Value): boolean {
  const first = valueCode(left);
  return first !== undefined && first === valueCode(right);
}

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;

export function valueCode(value: Value, depth = 0): string | undefined {
  if (depth > SPREAD_LIMITS.depthMax) {
    return undefined;
  }
  switch (value.kind) {
    case 'primitive': {
      if (value.value === undefined) {
        return depth === 0 ? 'undefined' : undefined;
      }
      return JSON.stringify(value.value);
    }
    case 'asset':
      return value.name;
    case 'array': {
      if (!value.complete) {
        return undefined;
      }
      const items = value.items.map((item) => valueCode(item, depth + 1));
      return items.every((item) => item !== undefined) ? `[${items.join(', ')}]` : undefined;
    }
    case 'object': {
      if (value.open) {
        return undefined;
      }
      const parts: string[] = [];
      for (const [key, member] of value.members) {
        const code = member.presence === 'always' ? valueCode(member.value, depth + 1) : undefined;
        if (code === undefined) {
          return undefined;
        }
        parts.push(`${IDENTIFIER.test(key) ? key : JSON.stringify(key)}: ${code}`);
      }
      const text = parts.length === 0 ? '{}' : `{ ${parts.join(', ')} }`;
      return text.length > LIMITS.attrCharsMax ? undefined : text;
    }
    case 'unknown':
      return undefined;
    default: {
      const exhaustive: never = value;
      return exhaustive;
    }
  }
}

export function fromData(data: unknown, depth = 0): Value {
  if (data === null) {
    return primitive(undefined);
  }
  if (typeof data === 'string' || typeof data === 'number' || typeof data === 'boolean') {
    return primitive(data);
  }
  if (depth >= SPREAD_LIMITS.depthMax) {
    return UNKNOWN;
  }
  const list = toArray(data);
  if (list !== undefined) {
    const shown = list.slice(0, SPREAD_LIMITS.entriesMax);
    return { kind: 'array', items: shown.map((item) => fromData(item, depth + 1)), complete: shown.length === list.length, varies: false };
  }
  const record = toRecord(data);
  if (record === undefined) {
    return UNKNOWN;
  }
  const keys = Object.keys(record);
  const members = new Map<string, Member>(
    keys.slice(0, SPREAD_LIMITS.entriesMax).map((key) => [key, { presence: 'always', value: fromData(record[key], depth + 1) }]),
  );
  return objectValue(members, { open: keys.length > SPREAD_LIMITS.entriesMax });
}

const SAMPLE_STRING_CHARS_MAX = 160;
const SAMPLE_KEYS_MAX = 64;

export function fromSample(data: unknown, depth = 0): Value {
  if (data === null || data === undefined) {
    return varying(primitive(undefined));
  }
  if (typeof data === 'string') {
    const clipped = data.length === SAMPLE_STRING_CHARS_MAX + 1 && data.endsWith('…');
    return clipped ? UNKNOWN : varying(primitive(data));
  }
  if (typeof data === 'number' || typeof data === 'boolean') {
    return varying(primitive(data));
  }
  if (depth >= SPREAD_LIMITS.depthMax) {
    return UNKNOWN;
  }
  const list = toArray(data);
  if (list !== undefined) {
    const items = list.filter((item) => toRecord(item)?.['__stacki'] !== 'more');
    return { kind: 'array', items: items.map((item) => fromSample(item, depth + 1)), complete: items.length === list.length, varies: true };
  }
  const record = toRecord(data);
  if (record === undefined || typeof record['__stacki'] === 'string') {
    return UNKNOWN;
  }
  const keys = Object.keys(record);
  const members = new Map<string, Member>(keys.map((key) => [key, { presence: 'always', value: fromSample(record[key], depth + 1) }]));
  return objectValue(members, { open: keys.length >= SAMPLE_KEYS_MAX, varies: true });
}
