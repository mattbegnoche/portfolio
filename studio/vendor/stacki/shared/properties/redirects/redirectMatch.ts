import { assert } from '../../core/assert';
import { PLATFORM_LIMITS } from '../../core/limits';

type PatternPart =
  { readonly kind: 'literal'; readonly text: string } | { readonly kind: 'one'; readonly name: string } | { readonly kind: 'rest'; readonly name: string };

export interface MatchedRule {
  readonly from: string;
  readonly to: string;
  readonly status: number | undefined;
}

export interface TraceStep {
  readonly index: number;
  readonly from: string;
  readonly to: string;
  readonly status: number;
}

export type TraceEnd =
  | { readonly kind: 'page'; readonly address: string }
  | { readonly kind: 'external'; readonly address: string }
  | { readonly kind: 'missing'; readonly address: string }
  | { readonly kind: 'loop'; readonly address: string };

export interface Trace {
  readonly steps: readonly TraceStep[];
  readonly end: TraceEnd;
}

export interface TraceContext {
  readonly pages: readonly string[];
  readonly routes: readonly string[];
  readonly winner: 'first' | 'last';
}

const SEGMENTS_MAX = PLATFORM_LIMITS.arrayLengthMax;

export function comparable(address: string): string {
  const bare = address.replace(/[?#].*$/, '');
  return bare.length > 1 ? bare.replace(/\/+$/, '') : bare;
}

function partsOf(pattern: string): readonly PatternPart[] | undefined {
  const segments = comparable(pattern)
    .split('/')
    .filter((segment) => segment.length > 0);
  if (segments.length > SEGMENTS_MAX) {
    return undefined;
  }
  return segments.map((segment, index): PatternPart => {
    const last = index === segments.length - 1;
    if (last && segment === '*') {
      return { kind: 'rest', name: 'splat' };
    }
    const spread = /^\[\.\.\.([A-Za-z0-9_]+)\]$/.exec(segment);
    if (last && spread?.[1] !== undefined) {
      return { kind: 'rest', name: spread[1] };
    }
    const bracket = /^\[([A-Za-z0-9_]+)\]$/.exec(segment);
    if (bracket?.[1] !== undefined) {
      return { kind: 'one', name: bracket[1] };
    }
    const colon = /^:([A-Za-z0-9_]+)$/.exec(segment);
    if (colon?.[1] !== undefined) {
      return { kind: 'one', name: colon[1] };
    }
    return { kind: 'literal', text: segment };
  });
}

export function isPattern(address: string): boolean {
  return (partsOf(address) ?? []).some((part) => part.kind !== 'literal');
}

export function matchAddress(pattern: string, address: string): ReadonlyMap<string, string> | undefined {
  const parts = partsOf(pattern);
  const segments = comparable(address)
    .split('/')
    .filter((segment) => segment.length > 0);
  if (parts === undefined || segments.length > SEGMENTS_MAX) {
    return undefined;
  }
  const captured = new Map<string, string>();
  for (const [index, part] of parts.entries()) {
    if (part.kind === 'rest') {
      assert(index === parts.length - 1, 'A rest part ends its pattern');
      captured.set(part.name, segments.slice(index).join('/'));
      return captured;
    }
    const segment = segments[index];
    if (segment === undefined) {
      return undefined;
    }
    if (part.kind === 'literal') {
      if (part.text !== segment) {
        return undefined;
      }
    } else {
      captured.set(part.name, segment);
    }
  }
  return segments.length === parts.length ? captured : undefined;
}

export function fillAddress(target: string, captured: ReadonlyMap<string, string>): string {
  const filled = target.replace(
    /\[\.\.\.([A-Za-z0-9_]+)\]|\[([A-Za-z0-9_]+)\]|:([A-Za-z0-9_]+)/g,
    (whole, spread: unknown, bracket: unknown, colon: unknown) => {
      const name = [spread, bracket, colon].find((each): each is string => typeof each === 'string');
      return name === undefined ? whole : (captured.get(name) ?? whole);
    },
  );
  return filled.replace(/([^:/])\/{2,}/g, '$1/');
}

function internal(address: string): boolean {
  return address.startsWith('/') && !address.startsWith('//');
}

export function ruleFor(rules: readonly MatchedRule[], address: string, winner: 'first' | 'last'): { readonly index: number; readonly to: string } | undefined {
  const order = winner === 'first' ? rules.map((_, index) => index) : rules.map((_, index) => rules.length - 1 - index);
  let pattern: { readonly index: number; readonly to: string } | undefined;
  for (const index of order) {
    const rule = rules[index];
    assert(rule !== undefined, 'An index from the list names a rule');
    const captured = matchAddress(rule.from, address);
    if (captured === undefined) {
      continue;
    }
    const found = { index, to: fillAddress(rule.to, captured) };
    if (winner === 'first' || !isPattern(rule.from)) {
      return found;
    }
    pattern ??= found;
  }
  return pattern;
}

function isPage(address: string, context: TraceContext): boolean {
  const key = comparable(address);
  if (context.pages.some((page) => comparable(page) === key)) {
    return true;
  }
  return context.routes.some((route) => matchAddress(route, address) !== undefined);
}

export function traceRedirects(rules: readonly MatchedRule[], address: string, context: TraceContext): Trace {
  assert(address.startsWith('/'), 'A traced address is a path on this site');
  const steps: TraceStep[] = [];
  const passed = new Set<string>();
  let current = address;
  for (let step = 0; step <= rules.length; step += 1) {
    const key = comparable(current);
    if (passed.has(key)) {
      return { steps, end: { kind: 'loop', address: current } };
    }
    passed.add(key);
    const found = ruleFor(rules, current, context.winner);
    if (found === undefined) {
      return { steps, end: isPage(current, context) ? { kind: 'page', address: current } : { kind: 'missing', address: current } };
    }
    const rule = rules[found.index];
    assert(rule !== undefined, 'A found rule is in the list');
    steps.push({ index: found.index, from: current, to: found.to, status: rule.status ?? 301 });
    if (!internal(found.to)) {
      return { steps, end: { kind: 'external', address: found.to } };
    }
    current = found.to;
  }
  assert(false, 'A visit longer than the list has passed an address twice');
  return { steps, end: { kind: 'loop', address: current } };
}
