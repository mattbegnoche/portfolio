import { assert } from '../../../core/assert';
import { isUnsafeKey, REST_SOURCE_LIMITS } from './restLimits';
import { idOf, isReadableKey, ownValue, pickFields, type RestFieldKind, type RestFieldPath } from './restPick';

export const REST_FIELD_TYPES = ['text', 'long-text', 'number', 'boolean', 'date', 'link', 'image', 'list', 'json'] as const;
export type RestFieldType = (typeof REST_FIELD_TYPES)[number];

export function isRestFieldType(input: unknown): input is RestFieldType {
  return typeof input === 'string' && REST_FIELD_TYPES.some((type) => type === input);
}

export function kindOfType(type: RestFieldType): RestFieldKind {
  switch (type) {
    case 'list':
      return 'list';
    case 'json':
      return 'json';
    case 'text':
    case 'long-text':
    case 'number':
    case 'boolean':
    case 'date':
    case 'link':
    case 'image':
      return 'value';
    default: {
      const exhaustive: never = type;
      return exhaustive;
    }
  }
}

export function typesForKind(kind: RestFieldKind): readonly RestFieldType[] {
  switch (kind) {
    case 'value':
      return ['text', 'long-text', 'number', 'boolean', 'date', 'link', 'image'];
    case 'list':
      return ['list', 'json'];
    case 'json':
      return ['json'];
    default: {
      const exhaustive: never = kind;
      return exhaustive;
    }
  }
}

export interface DetectedList {
  readonly path: string;
  readonly count: number;
}

export interface DetectedField extends RestFieldPath {
  readonly label: string;
  readonly guess: RestFieldType;
  readonly present: number;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;
const WEB_LINK = /^https?:\/\/[^\s]+$/i;
const IMAGE_LINK = /\.(?:avif|gif|jpe?g|png|svg|webp)(?:[?#][^\s]*)?$/i;
const LONG_TEXT_CHARS_MIN = 200;
const ADDRESS_NAMES = ['slug', 'id', 'handle', 'key', 'uuid', 'code', 'sku'] as const;

export function detectLists(reply: unknown): readonly DetectedList[] {
  const lists: DetectedList[] = [];
  const queue: { readonly value: unknown; readonly path: string; readonly depth: number }[] = [{ value: reply, path: '', depth: 0 }];
  for (let at = 0; at < queue.length && at < REST_SOURCE_LIMITS.listNodesMax && lists.length < REST_SOURCE_LIMITS.listsMax; at += 1) {
    const node = queue[at];
    assert(node !== undefined, 'detectLists: the cursor stays inside the queue');
    if (Array.isArray(node.value)) {
      if (holdsObjects(node.value)) {
        lists.push({ path: node.path, count: node.value.length });
      }
    } else if (typeof node.value === 'object' && node.value !== null && node.depth < REST_SOURCE_LIMITS.listDepthMax) {
      for (const key of Object.keys(node.value)) {
        const path = node.path === '' ? key : `${node.path}.${key}`;
        if (isReadableKey(key) && path.length <= REST_SOURCE_LIMITS.pathCharsMax) {
          queue.push({ value: ownValue(node.value, key), path, depth: node.depth + 1 });
        }
      }
    }
  }
  assert(lists.length <= REST_SOURCE_LIMITS.listsMax, 'detectLists: the lists are bounded');
  return lists;
}

function holdsObjects(items: readonly unknown[]): boolean {
  const sample = items.slice(0, REST_SOURCE_LIMITS.sampleItemsMax);
  const objects = sample.filter((item) => typeof item === 'object' && item !== null && !Array.isArray(item)).length;
  return objects > 0 && objects * 2 >= sample.length;
}

export function detectFields(items: readonly unknown[]): readonly DetectedField[] {
  const sample = items.slice(0, REST_SOURCE_LIMITS.sampleItemsMax);
  const observed = new Map<string, Observation>();
  for (const item of sample) {
    observe(item, [], observed);
  }
  const objectKeys = new Set(
    [...observed.values()].filter((each) => each.path.length === 1 && each.shapes.size === 1 && each.shapes.has('object')).map((each) => each.path[0]),
  );
  for (const item of sample) {
    for (const key of objectKeys) {
      if (key !== undefined) {
        observe(ownValue(item, key), [key], observed);
      }
    }
  }
  const keys = new Set<string>();
  const fields: DetectedField[] = [];
  for (const observation of observed.values()) {
    if (fields.length >= REST_SOURCE_LIMITS.fieldsMax) {
      break;
    }
    const first = observation.path[0];
    if (observation.path.length === 1 && first !== undefined && objectKeys.has(first)) {
      continue;
    }
    const kind = kindOfShapes(observation.shapes);
    const key = uniqueKey(fieldKeyOf(observation.path), keys);
    keys.add(key);
    fields.push({
      key,
      path: observation.path,
      kind,
      label: observation.path.join('.'),
      guess: guessType(kind, observation.values),
      present: observation.present,
    });
  }
  assert(fields.length <= REST_SOURCE_LIMITS.fieldsMax, 'detectFields: the fields are bounded');
  return fields;
}

type Shape = 'plain' | 'plain-list' | 'other-list' | 'object';

interface Observation {
  readonly path: readonly string[];
  readonly shapes: Set<Shape>;
  readonly values: unknown[];
  present: number;
}

function observe(node: unknown, base: readonly string[], observed: Map<string, Observation>): void {
  if (typeof node !== 'object' || node === null || Array.isArray(node)) {
    return;
  }
  for (const key of Object.keys(node)) {
    const value = ownValue(node, key);
    if (!isReadableKey(key) || value === null || value === undefined) {
      continue;
    }
    const path = [...base, key];
    const id = JSON.stringify(path);
    let observation = observed.get(id);
    if (observation === undefined) {
      if (observed.size >= REST_SOURCE_LIMITS.fieldsMax * 4) {
        continue;
      }
      observation = { path, shapes: new Set(), values: [], present: 0 };
      observed.set(id, observation);
    }
    observation.present += 1;
    observation.shapes.add(shapeOf(value));
    observation.values.push(value);
  }
}

function shapeOf(value: unknown): Shape {
  if (Array.isArray(value)) {
    return value.every((each) => typeof each === 'string' || typeof each === 'number' || typeof each === 'boolean') ? 'plain-list' : 'other-list';
  }
  return typeof value === 'object' && value !== null ? 'object' : 'plain';
}

function kindOfShapes(shapes: ReadonlySet<Shape>): RestFieldKind {
  if (shapes.size === 1 && shapes.has('plain')) {
    return 'value';
  }
  if (shapes.size === 1 && shapes.has('plain-list')) {
    return 'list';
  }
  return 'json';
}

function guessType(kind: RestFieldKind, values: readonly unknown[]): RestFieldType {
  if (kind === 'list') {
    return 'list';
  }
  if (kind === 'json') {
    return 'json';
  }
  if (values.every((value) => typeof value === 'boolean')) {
    return 'boolean';
  }
  if (values.every((value) => typeof value === 'number')) {
    return 'number';
  }
  const texts = values.filter((value): value is string => typeof value === 'string');
  if (texts.length !== values.length) {
    return 'text';
  }
  if (texts.length > 0 && texts.every((text) => ISO_DATE.test(text))) {
    return 'date';
  }
  if (texts.length > 0 && texts.every((text) => WEB_LINK.test(text))) {
    return texts.every((text) => IMAGE_LINK.test(text)) ? 'image' : 'link';
  }
  return texts.some((text) => text.length > LONG_TEXT_CHARS_MIN || text.includes('\n')) ? 'long-text' : 'text';
}

export function fieldKeyOf(path: readonly string[]): string {
  assert(path.length >= 1, 'fieldKeyOf: a field has a path');
  const parts = path.map((segment, index) => {
    const plain = /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(segment) ? segment : camelWords(segment);
    return index === 0 ? plain : capitalized(plain);
  });
  const joined = parts.join('');
  const key = joined === '' ? 'field' : /^[0-9]/.test(joined) ? `_${joined}` : joined;
  return isUnsafeKey(key) ? `${key}Field` : key.slice(0, REST_SOURCE_LIMITS.keyCharsMax);
}

function camelWords(segment: string): string {
  const words = segment.split(/[^A-Za-z0-9]+/).filter((word) => word.length > 0);
  return words.map((word, index) => (index === 0 ? word.charAt(0).toLowerCase() + word.slice(1) : capitalized(word))).join('');
}

function capitalized(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

function uniqueKey(key: string, taken: ReadonlySet<string>): string {
  if (!taken.has(key)) {
    return key;
  }
  for (let suffix = 2; suffix <= taken.size + 2; suffix += 1) {
    const candidate = `${key}${suffix}`;
    if (!taken.has(candidate)) {
      return candidate;
    }
  }
  throw new Error('uniqueKey: a finite set cannot take every suffix');
}

export function suggestAddress(items: readonly unknown[], fields: readonly DetectedField[]): string | undefined {
  const sample = items.slice(0, REST_SOURCE_LIMITS.sampleItemsMax);
  const candidates = fields.filter((field) => field.kind === 'value' && (field.guess === 'text' || field.guess === 'number'));
  const qualifies = (field: DetectedField): boolean => uniqueAddresses(sample, field);
  const named = ADDRESS_NAMES.map((name) => candidates.find((field) => field.path.length === 1 && field.path[0]?.toLowerCase() === name)).find(
    (field) => field !== undefined && qualifies(field),
  );
  return (named ?? candidates.find(qualifies))?.key;
}

export function uniqueAddresses(items: readonly unknown[], field: RestFieldPath): boolean {
  const seen = new Set<string>();
  for (const item of items) {
    const id = idOf(pickFields(item, [field]), field.key);
    if (id === undefined || seen.has(id)) {
      return false;
    }
    seen.add(id);
  }
  return items.length > 0;
}
