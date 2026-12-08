import { assert } from '../../core/assert';
import type { Span } from './managerTypes';

const ATTRIBUTE_CLAUSE = /(\bimport\b[^;'"]*?(["'])[^"'\n]*\2)(\s*\b(?:with|assert)\s*\{[^{}]*\})/g;

export interface MaskedAttributes {
  readonly text: string;
  readonly clauses: readonly Span[];
}

export function maskImportAttributes(text: string): MaskedAttributes {
  const clauses: Span[] = [];
  const masked = text.replace(ATTRIBUTE_CLAUSE, (whole: string, head: string, _quote: string, clause: string, offset: number) => {
    const from = offset + head.length;
    clauses.push({ from, to: from + clause.length });
    return head + clause.replace(/[^\n]/g, ' ');
  });
  assert(masked.length === text.length, 'A masked frontmatter keeps every offset');
  return { text: masked, clauses };
}

export function clauseAfter(clauses: readonly Span[], text: string, end: number): Span | undefined {
  const clause = clauses.find((candidate) => candidate.from >= end && text.slice(end, candidate.from).trim() === '');
  return clause;
}
