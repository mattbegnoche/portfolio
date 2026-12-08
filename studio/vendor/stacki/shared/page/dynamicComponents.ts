
import { assert } from '../core/assert';
import { count, data, list, object, optional, pathText, record, text, type Data } from '../core/boundary';

export interface DynamicComponentRef {
  readonly name: string;
  readonly file: string;
}

export interface DataOrigin {
  readonly file: string;
  readonly pointer: readonly (string | number)[];
}

export interface DynamicProp {
  readonly name: string;
  readonly value: Data;
  readonly origin: DataOrigin | undefined;
}

export type DynamicUnresolvedReason = 'missing-key' | 'unreadable-lookup' | 'unknown-item';

export type DynamicOutcome =
  | { readonly kind: 'component'; readonly component: DynamicComponentRef }
  | { readonly kind: 'none'; readonly reason: DynamicUnresolvedReason }
  | { readonly kind: 'unresolved'; readonly reason: DynamicUnresolvedReason };

export interface DynamicCopy {
  readonly iterations: readonly number[];
  readonly key: string | undefined;
  readonly outcome: DynamicOutcome;
  readonly props: readonly DynamicProp[];
  readonly propsOrigin: DataOrigin | undefined;
}

export interface DynamicTag {
  readonly path: string;
  readonly name: string;
  readonly candidates: readonly DynamicComponentRef[];
  readonly copies: readonly DynamicCopy[] | undefined;
}

export interface DynamicComponentsReply {
  readonly tags: readonly DynamicTag[];
}

export function renderedCopies(tag: DynamicTag): readonly DynamicCopy[] | undefined {
  if (tag.copies === undefined) {
    return undefined;
  }
  const rendered = tag.copies.filter((copy) => copy.outcome.kind !== 'none');
  assert(rendered.length <= tag.copies.length, 'renderedCopies: a filter never adds copies');
  return rendered;
}

export function copyAtOccurrence(tag: DynamicTag, occurrence: number): DynamicCopy | undefined {
  if (!Number.isSafeInteger(occurrence)) {
    return undefined;
  }
  if (occurrence < 0) {
    return undefined;
  }
  return renderedCopies(tag)?.[occurrence];
}

export function dataAtPointer(root: Data, pointer: readonly (string | number)[]): Data {
  let value: Data = root;
  for (const step of pointer) {
    if (Array.isArray(value) && typeof step === 'number') {
      value = value[step];
    } else if (isDataRecord(value) && typeof step === 'string') {
      value = Object.hasOwn(value, step) ? value[step] : undefined;
    } else {
      return undefined;
    }
  }
  return value;
}

export function dataWithPointer(root: Data, pointer: readonly (string | number)[], value: Data): Data | undefined {
  const containers: Data[] = [];
  let at: Data = root;
  for (const [place, step] of pointer.entries()) {
    containers.push(at);
    const last = place === pointer.length - 1;
    if (Array.isArray(at) && typeof step === 'number') {
      if (step < at.length) {
        at = at[step];
      } else {
        return undefined;
      }
    } else if (isDataRecord(at) && typeof step === 'string') {
      at = Object.hasOwn(at, step) ? at[step] : undefined;
    } else {
      return undefined;
    }
    if (!last && at === undefined) {
      return undefined;
    }
  }
  assert(containers.length === pointer.length, 'dataWithPointer: one container per step');
  let written: Data = value;
  for (let place = pointer.length - 1; place >= 0; place -= 1) {
    const container = containers[place];
    const step = pointer[place];
    if (Array.isArray(container) && typeof step === 'number') {
      const copy = [...container];
      copy[step] = written;
      written = copy;
    } else if (isDataRecord(container) && typeof step === 'string') {
      written = withField(container, step, written);
    } else {
      assert(false, 'dataWithPointer: the way up retraces the way down');
    }
  }
  return written;
}

function withField(record: { readonly [key: string]: Data }, key: string, value: Data): Data {
  if (value !== undefined) {
    return { ...record, [key]: value };
  }
  const kept: { [key: string]: Data } = {};
  for (const [name, field] of Object.entries(record)) {
    if (name !== key) {
      kept[name] = field;
    }
  }
  assert(!Object.hasOwn(kept, key), 'withField: the cleared key is gone');
  return kept;
}

function isDataRecord(value: Data): value is { readonly [key: string]: Data } {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}


const REASONS: readonly DynamicUnresolvedReason[] = ['missing-key', 'unreadable-lookup', 'unknown-item'];

function reason(input: unknown): DynamicUnresolvedReason {
  const found = REASONS.find((candidate) => candidate === input);
  if (found === undefined) {
    throw new Error('DynamicOutcome.reason: unknown value');
  }
  return found;
}

const componentRef = object({ name: text, file: pathText });

function pointerStep(input: unknown): string | number {
  if (typeof input === 'number') {
    return count(input);
  }
  return text(input);
}

const origin = object({ file: pathText, pointer: list(pointerStep) });

function prop(input: unknown): DynamicProp {
  const source = record(input);
  return { name: text(source['name']), value: data(source['value']), origin: optional(origin)(source['origin']) };
}

function outcome(input: unknown): DynamicOutcome {
  const source = record(input);
  switch (source['kind']) {
    case 'component':
      return { kind: 'component', component: componentRef(source['component']) };
    case 'none':
      return { kind: 'none', reason: reason(source['reason']) };
    case 'unresolved':
      return { kind: 'unresolved', reason: reason(source['reason']) };
    default:
      throw new Error('DynamicOutcome.kind: unknown value');
  }
}

function copy(input: unknown): DynamicCopy {
  const source = record(input);
  return {
    iterations: list(count)(source['iterations']),
    key: optional(text)(source['key']),
    outcome: outcome(source['outcome']),
    props: list(prop)(source['props']),
    propsOrigin: optional(origin)(source['propsOrigin']),
  };
}

const PATH = /^\d+(?:\.\d+)*$/;

function tag(input: unknown): DynamicTag {
  const source = record(input);
  const path = text(source['path']);
  if (!PATH.test(path)) {
    throw new Error('DynamicTag.path: expected an index path');
  }
  return {
    path,
    name: text(source['name']),
    candidates: list(componentRef)(source['candidates']),
    copies: optional(list(copy))(source['copies']),
  };
}

export function parseDynamicComponentsReply(input: unknown): DynamicComponentsReply {
  const source = record(input);
  return { tags: list(tag)(source['tags']) };
}
