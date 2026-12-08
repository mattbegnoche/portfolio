
import { assert } from '../core/assert';
import { PLATFORM_LIMITS } from '../core/limits';

export const LOOP_TAIL_LIMITS = {
  stepsMax: 8,
  charsMax: PLATFORM_LIMITS.stringUnitsMax,
  separatorCharsMax: PLATFORM_LIMITS.stringUnitsMax,
} as const satisfies Record<string, number>;

export type LoopTailStep =
  | {
      readonly kind: 'join';
      readonly separator: string;
      readonly text: string;
      readonly code: string;
    }
  | { readonly kind: 'filter-boolean'; readonly code: string };

const NAME = '[A-Za-z_$][\\w$]*';
const QUOTED = `"(?:[^"\\\\\\n]|\\\\.)*"|'(?:[^'\\\\\\n]|\\\\.)*'`;
const JOIN_AFTER = new RegExp(
  `^\\s*\\.\\s*flatMap\\(\\s*(?:\\(\\s*(${NAME})\\s*\\)|(${NAME}))\\s*=>\\s*\\[\\s*(${NAME})\\s*,\\s*(${QUOTED})\\s*,?\\s*\\]\\s*,?\\s*\\)`,
);
const FILTER_BOOLEAN = /^\s*\.\s*filter\(\s*Boolean\s*,?\s*\)/;

export function readLoopTail(tail: string): readonly LoopTailStep[] | undefined {
  if (LOOP_TAIL_LIMITS.charsMax < tail.length) {
    return undefined;
  }
  const steps: LoopTailStep[] = [];
  let rest = tail;
  for (let index = 0; index < LOOP_TAIL_LIMITS.stepsMax; index++) {
    const step = readLoopTailStep(rest);
    if (step === undefined) {
      break;
    }
    steps.push(step);
    rest = rest.slice(step.code.length);
  }
  if (rest.trim() !== '') {
    return undefined;
  }
  if (steps.length === 0) {
    return undefined;
  }
  assert(steps.map((step) => step.code).join('') + rest === tail, 'A tail is exactly its steps and trailing whitespace');
  return steps;
}

export function readLoopTailStep(text: string): LoopTailStep | undefined {
  const filter = FILTER_BOOLEAN.exec(text);
  if (filter !== null) {
    return { kind: 'filter-boolean', code: filter[0] };
  }
  const join = JOIN_AFTER.exec(text);
  if (join === null) {
    return undefined;
  }
  const parameter = join[1] ?? join[2];
  const separator = join[4];
  if (parameter === undefined || separator === undefined) {
    return undefined;
  }
  if (join[3] !== parameter) {
    return undefined;
  }
  if (LOOP_TAIL_LIMITS.separatorCharsMax < separator.length) {
    return undefined;
  }
  const value = separatorText(separator);
  if (value === undefined) {
    return undefined;
  }
  assert(join[0].length <= text.length, 'A step is part of its text');
  return { kind: 'join', separator, text: value, code: join[0] };
}

function separatorText(quoted: string): string | undefined {
  assert(quoted.length >= 2, 'A quoted separator has its quotes');
  const inner = quoted.slice(1, -1);
  let out = '';
  for (let i = 0; i < inner.length; i++) {
    const character = inner.charAt(i);
    if (character !== '\\') {
      out += character;
      continue;
    }
    const next = inner.charAt(i + 1);
    i += 1;
    if (next === 'n') {
      out += '\n';
    } else if (next === 't') {
      out += '\t';
    } else if (next === '\\' || next === '"' || next === "'") {
      out += next;
    } else {
      return undefined;
    }
  }
  return out;
}
