
import { assert } from '../../../shared/core/assert';
import { LIMITS } from '../../../shared/core/limits';
import type { Attr } from '../../../shared/page/pageNode';
import type { AttributePlacement } from '../../../shared/engine/intent';
import { evaluateCode } from './spreadEvaluate';
import { spreadNames, type SpreadScopeInput } from './spreadScope';
import { UNKNOWN, varying, type Presence, type Value } from './spreadValue';

export type { SpreadScopeInput } from './spreadScope';
export type { Value as SpreadValue } from './spreadValue';

export type SpreadField =
  | { readonly kind: 'none' }
  | { readonly kind: 'filled'; readonly source: string; readonly value: Value; readonly replacesWritten: boolean }
  | { readonly kind: 'maybe'; readonly source: string; readonly showsWritten: boolean }
  | { readonly kind: 'overrides'; readonly source: string }
  | { readonly kind: 'adds'; readonly source: string };

export interface SpreadFieldReading {
  readonly field: SpreadField;
  readonly underneath: boolean;
  readonly placement: AttributePlacement | undefined;
}

export interface SpreadReading {
  readonly spreads: boolean;
  readonly field: (name: string) => SpreadFieldReading;
}

export interface SpreadNode {
  readonly kind: string;
  readonly dynamicTag?: boolean | undefined;
  readonly props?: Readonly<Record<string, Attr | undefined>> | undefined;
}

const NONE: SpreadFieldReading = { field: { kind: 'none' }, underneath: false, placement: undefined };
export const NO_SPREADS: SpreadReading = { spreads: false, field: () => NONE };

type Write =
  { readonly kind: 'written'; readonly name: string; readonly attr: Attr } | { readonly kind: 'spread'; readonly key: string; readonly value: Value };

type Winner =
  | { readonly from: 'none' }
  | { readonly from: 'written' }
  | { readonly from: 'spread'; readonly source: string; readonly value: Value }
  | { readonly from: 'maybe'; readonly sources: readonly string[]; readonly under: Exclude<Winner, { readonly from: 'maybe' }> };

type Host = 'element' | 'component';

interface Lookup {
  readonly presence: Presence;
  readonly value: Value;
}

export function readSpreads(node: SpreadNode, scope: () => SpreadScopeInput): SpreadReading {
  const entries = Object.entries(node.props ?? {});
  assert(entries.length <= LIMITS.attrsPerNodeMax, 'readSpreads: attribute limit exceeded');
  if (!entries.some(([, attr]) => attr?.type === 'spread')) {
    return NO_SPREADS;
  }
  const read = spreadNames(scope());
  const writes = entries.flatMap(([key, attr]): Write[] => {
    if (attr === undefined) {
      return [];
    }
    return attr.type === 'spread' ? [{ kind: 'spread', key, value: evaluateCode(attr.value, read) }] : [{ kind: 'written', name: key, attr }];
  });
  const host: Host = node.kind === 'element' && node.dynamicTag !== true ? 'element' : 'component';
  const known = new Map<string, SpreadFieldReading>();
  return {
    spreads: true,
    field: (name) => {
      const kept = known.get(name) ?? readField(writes, name, host);
      known.set(name, kept);
      return kept;
    },
  };
}

function reaches(name: string): boolean {
  return name !== 'slot' && !name.startsWith('...') && !name.includes(':');
}

function readField(writes: readonly Write[], name: string, host: Host): SpreadFieldReading {
  if (!reaches(name)) {
    return NONE;
  }
  const without = writes.filter((write) => write.kind === 'spread' || write.name !== name);
  const under = winnerOf(without, name, host);
  if (under.from === 'none') {
    return host === 'component' && name === 'class' ? classListReading(writes) : NONE;
  }
  const now = winnerOf(writes, name, host);
  const written = writes.some((write) => write.kind === 'written' && write.name === name);
  const field = fieldOf({ now, under, written });
  return { field, underneath: true, placement: placementOf({ writes, name, host }, field) };
}

function winnerOf(writes: readonly Write[], name: string, host: Host): Winner {
  const element = host === 'element';
  const ordered = element ? [...writes].reverse() : writes;
  let winner: Winner = { from: 'none' };
  for (const write of ordered) {
    if (write.kind === 'written') {
      if (write.name === name && !(element && printsNothing(write.attr))) {
        winner = { from: 'written' };
      }
      continue;
    }
    const found = lookup(write.value, name, host);
    if (found === undefined) {
      continue;
    }
    if (found.presence === 'always') {
      winner = { from: 'spread', source: write.key, value: found.value };
    } else {
      const sources: readonly string[] = winner.from === 'maybe' ? [...winner.sources, write.key] : [write.key];
      const below: Exclude<Winner, { readonly from: 'maybe' }> = winner.from === 'maybe' ? winner.under : winner;
      winner = { from: 'maybe', sources, under: below };
    }
  }
  return winner;
}

function lookup(value: Value, name: string, host: Host): Lookup | undefined {
  const element = host === 'element';
  const found = member(value, name);
  if (found !== undefined || !(element && name === 'class')) {
    return element ? elementLookup(found) : found;
  }
  return elementLookup(member(value, 'class:list'));
}

function member(value: Value, name: string): Lookup | undefined {
  switch (value.kind) {
    case 'object': {
      const found = value.members.get(name);
      if (found !== undefined) {
        return value.varies ? { presence: found.presence, value: varying(found.value) } : found;
      }
      return value.open ? { presence: 'maybe', value: UNKNOWN } : undefined;
    }
    case 'primitive':
    case 'array':
      return undefined;
    case 'asset':
    case 'unknown':
      return { presence: 'maybe', value: UNKNOWN };
    default: {
      const exhaustive: never = value;
      return exhaustive;
    }
  }
}

function elementLookup(found: Lookup | undefined): Lookup | undefined {
  if (found === undefined) {
    return undefined;
  }
  const value = found.value;
  if (value.kind === 'unknown') {
    return { presence: 'maybe', value };
  }
  const nothing = value.kind === 'primitive' && (value.value === undefined || value.value === false);
  if (!nothing) {
    return found;
  }
  return value.varies ? { presence: 'maybe', value: UNKNOWN } : undefined;
}

function printsNothing(attr: Attr): boolean {
  return attr.type === 'expr' && /^(undefined|null|false)$/.test(attr.value.trim());
}

function fieldOf(read: { readonly now: Winner; readonly under: Exclude<Winner, { readonly from: 'none' }>; readonly written: boolean }): SpreadField {
  const { now, under, written } = read;
  switch (now.from) {
    case 'written':
      return { kind: 'overrides', source: sourceOf(under) };
    case 'spread':
      return { kind: 'filled', source: now.source, value: now.value, replacesWritten: written };
    case 'maybe': {
      if (now.under.from === 'spread') {
        const source = [now.under.source, ...now.sources].join(', ');
        return { kind: 'filled', source, value: UNKNOWN, replacesWritten: written };
      }
      return { kind: 'maybe', source: now.sources.join(', '), showsWritten: now.under.from === 'written' };
    }
    case 'none':
      return { kind: 'none' };
    default: {
      const exhaustive: never = now;
      return exhaustive;
    }
  }
}

function sourceOf(winner: Exclude<Winner, { readonly from: 'none' }>): string {
  switch (winner.from) {
    case 'spread':
      return winner.source;
    case 'maybe':
      return winner.sources.join(', ');
    case 'written':
      assert(false, 'sourceOf: a reading without the written value has none');
      return '';
    default: {
      const exhaustive: never = winner;
      return exhaustive;
    }
  }
}

function placementOf(
  tag: { readonly writes: readonly Write[]; readonly name: string; readonly host: Host },
  field: SpreadField,
): AttributePlacement | undefined {
  const { writes, name, host } = tag;
  const element = host === 'element';
  const at = writes.findIndex((write) => write.kind === 'written' && write.name === name);
  const relevant = writes.flatMap((write, index) =>
    write.kind === 'spread' && lookup(write.value, name, host) !== undefined ? [{ index, key: write.key }] : [],
  );
  const bound = element ? relevant[0] : relevant[relevant.length - 1];
  if (bound === undefined) {
    return undefined;
  }
  const winning = at === -1 || (element ? at < bound.index : at > bound.index);
  if (!winning && field.kind === 'maybe') {
    return undefined;
  }
  return { side: element ? 'before' : 'after', attribute: bound.key };
}

function classListReading(writes: readonly Write[]): SpreadFieldReading {
  for (const write of writes) {
    if (write.kind === 'spread' && write.value.kind === 'object' && write.value.members.has('class:list')) {
      return { field: { kind: 'adds', source: write.key }, underneath: false, placement: undefined };
    }
  }
  return NONE;
}
