
import { memo, useRef, type ComponentType, type ReactNode } from 'react';
import { assert } from '../../shared/core/assert';

export const MEMO_PANEL_LIMITS = {
  equalDepthMax: 3,
  trampolineDepthMax: 4,
  entriesMax: 4096,
} as const satisfies Record<string, number>;

export function memoPanel<Props extends object>(Panel: ComponentType<Props>, name: string): ComponentType<Props> {
  const Inner = memo(function MemoPanelInner({ props }: { readonly props: Props; readonly given: Props }): ReactNode {
    return <Panel {...props} />;
  }, sameGiven);
  function MemoPanelOuter(given: Props): ReactNode {
    const trampolines = useRef<Trampolines>({ byPlace: new Map(), copies: new WeakMap() });
    return <Inner props={withTrampolines(given, trampolines.current)} given={given} />;
  }
  MemoPanelOuter.displayName = `memoPanel(${name})`;
  return MemoPanelOuter;
}

export function useTrampolined<Value extends object>(value: Value): Value {
  const trampolines = useRef<Trampolines>({ byPlace: new Map(), copies: new WeakMap() });
  return withTrampolines(value, trampolines.current);
}

function sameGiven<Props extends object>(previous: { readonly given: Props }, next: { readonly given: Props }): boolean {
  return samePanelData(previous.given, next.given, 0);
}

export function samePanelData(before: unknown, after: unknown, depth: number): boolean {
  assert(depth <= MEMO_PANEL_LIMITS.equalDepthMax, 'samePanelData: the depth is bounded');
  if (before === after) {
    return true;
  }
  if (typeof before === 'function') {
    return typeof after === 'function';
  }
  if (depth < MEMO_PANEL_LIMITS.equalDepthMax) {
    if (Array.isArray(before)) {
      return Array.isArray(after) && sameArrays(before, after, depth + 1);
    }
    if (isPlainData(before)) {
      return isPlainData(after) && sameObjects(before, after, depth + 1);
    }
  }
  return false;
}

function sameArrays(before: readonly unknown[], after: readonly unknown[], depth: number): boolean {
  if (before.length !== after.length) {
    return false;
  }
  if (after.length > MEMO_PANEL_LIMITS.entriesMax) {
    return false;
  }
  return after.every((value, index) => samePanelData(before[index], value, depth));
}

function sameObjects(before: object, after: object, depth: number): boolean {
  const keys = Object.keys(after);
  if (keys.length > MEMO_PANEL_LIMITS.entriesMax) {
    return false;
  }
  if (Object.keys(before).length !== keys.length) {
    return false;
  }
  for (const key of keys) {
    if (!Object.hasOwn(before, key)) {
      return false;
    }
    if (!samePanelData(Reflect.get(before, key), Reflect.get(after, key), depth)) {
      return false;
    }
  }
  return true;
}

function isPlainData(value: unknown): value is object {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const prototype: unknown = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) {
    return false;
  }
  return !Object.hasOwn(value, '$$typeof');
}


interface Trampolines {
  readonly byPlace: Map<string, Trampoline>;
  readonly copies: WeakMap<object, unknown>;
}

interface Trampoline {
  readonly call: (...args: readonly unknown[]) => unknown;
  latest: unknown;
}

const holdsFunctionByObject = new WeakMap<object, boolean>();

function holdsFunction(value: unknown, depth: number): boolean {
  if (typeof value === 'function') {
    return true;
  }
  if (depth >= MEMO_PANEL_LIMITS.trampolineDepthMax) {
    return false;
  }
  if (!Array.isArray(value) && !isPlainData(value)) {
    return false;
  }
  const known = holdsFunctionByObject.get(value);
  if (known !== undefined) {
    return known;
  }
  const entries = Object.values(value);
  const holds = entries.length <= MEMO_PANEL_LIMITS.entriesMax && entries.some((entry: unknown) => holdsFunction(entry, depth + 1));
  holdsFunctionByObject.set(value, holds);
  return holds;
}

function withTrampolines<Props extends object>(props: Props, trampolines: Trampolines): Props {
  const result: Props = { ...props };
  for (const key of Object.keys(props)) {
    Reflect.set(result, key, trampolined(Reflect.get(props, key), key, 1, trampolines));
  }
  assert(Object.keys(result).length === Object.keys(props).length, 'memoPanel: the trampolined props have the same keys');
  return result;
}

function trampolined(value: unknown, place: string, depth: number, trampolines: Trampolines): unknown {
  assert(depth <= MEMO_PANEL_LIMITS.trampolineDepthMax, 'memoPanel: trampolines reach a bounded depth');
  if (typeof value === 'function') {
    return trampolineAt(place, value, trampolines);
  }
  if (!holdsFunction(value, depth)) {
    return value;
  }
  const container = containerOf(value);
  assert(container !== undefined, 'memoPanel: only objects and arrays hold functions to trampoline');
  const known = trampolines.copies.get(container);
  if (known !== undefined) {
    return known;
  }
  const copy = copyWithTrampolines(container, place, depth, trampolines);
  trampolines.copies.set(container, copy);
  return copy;
}

function containerOf(value: unknown): object | undefined {
  if (Array.isArray(value)) {
    const list: readonly unknown[] = value;
    return list;
  }
  return isPlainData(value) ? value : undefined;
}

function copyWithTrampolines(value: object, place: string, depth: number, trampolines: Trampolines): unknown {
  if (Array.isArray(value)) {
    return value.map((entry: unknown, index) => trampolined(entry, `${place}.${index}`, depth + 1, trampolines));
  }
  assert(isPlainData(value), 'memoPanel: only plain data holds functions to trampoline');
  const copy: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    copy[key] = trampolined(entry, `${place}.${key}`, depth + 1, trampolines);
  }
  return copy;
}

function trampolineAt(place: string, given: unknown, trampolines: Trampolines): Trampoline['call'] {
  assert(typeof given === 'function', 'memoPanel: a trampoline stands for a function');
  const known = trampolines.byPlace.get(place);
  if (known !== undefined) {
    known.latest = given;
    return known.call;
  }
  const trampoline: Trampoline = {
    latest: given,
    call: (...args: readonly unknown[]): unknown => {
      const target = trampoline.latest;
      assert(typeof target === 'function', `memoPanel: ${place} was given as a function`);
      const answer: unknown = Reflect.apply(target, undefined, args);
      return answer;
    },
  };
  assert(trampolines.byPlace.size < MEMO_PANEL_LIMITS.entriesMax, 'memoPanel: a panel is given a bounded number of functions');
  trampolines.byPlace.set(place, trampoline);
  return trampoline.call;
}
