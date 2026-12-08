
import { assert } from '../../../shared/core/assert';
import { CHIP_KINDS, type ChipKind, type ChipValue } from './chipKindTypes';

export const CHIP_FACTS_ATTRIBUTE = 'data-chip-facts';
export interface ChipHostFact {
  readonly value: ChipValue;
  readonly tip?: string | undefined;
}

export function chipFactsAttribute(facts: ReadonlyMap<string, ChipHostFact>): string {
  const out: Record<string, ChipHostFact> = {};
  for (const [path, fact] of facts) {
    assert(path.length > 0, 'chipFactsAttribute: a fact names a chip path');
    out[path] = fact;
  }
  return JSON.stringify(out);
}

export function hostFactOf(chip: Element, path: string): ChipHostFact | undefined {
  const holder = chip.closest(`[${CHIP_FACTS_ATTRIBUTE}]`);
  if (holder === null) {
    return undefined;
  }
  return parseChipFacts(holder.getAttribute(CHIP_FACTS_ATTRIBUTE) ?? '').get(path);
}

let lastParsed: { readonly text: string; readonly facts: ReadonlyMap<string, ChipHostFact> } | undefined;

export function parseChipFacts(text: string): ReadonlyMap<string, ChipHostFact> {
  if (lastParsed?.text === text) {
    return lastParsed.facts;
  }
  const facts = new Map<string, ChipHostFact>();
  let raw: unknown;
  try {
    const parsed: unknown = JSON.parse(text);
    raw = parsed;
  } catch (error: unknown) {
    void error;
    raw = undefined;
  }
  if (isPlainRecord(raw)) {
    for (const [path, entry] of Object.entries(raw)) {
      const fact = parseFact(entry);
      if (fact !== undefined && path.length > 0) {
        facts.set(path, fact);
      }
    }
  }
  lastParsed = { text, facts };
  return facts;
}

function parseFact(input: unknown): ChipHostFact | undefined {
  if (!isPlainRecord(input)) {
    return undefined;
  }
  const value = input['value'];
  if (!isPlainRecord(value)) {
    return undefined;
  }
  const kind = CHIP_KINDS.find((candidate) => candidate === value['kind']);
  if (kind === undefined) {
    return undefined;
  }
  const count = value['count'];
  return {
    value: chipValue(kind, typeof count === 'number' && Number.isSafeInteger(count) && count >= 0 ? count : undefined),
    tip: optionalText(input['tip']),
  };
}

function chipValue(kind: ChipKind, count: number | undefined): ChipValue {
  return count === undefined ? { kind } : { kind, count };
}

function optionalText(input: unknown): string | undefined {
  return typeof input === 'string' && input.length > 0 ? input : undefined;
}

function isPlainRecord(input: unknown): input is Readonly<Record<string, unknown>> {
  return typeof input === 'object' && input !== null && !Array.isArray(input);
}
