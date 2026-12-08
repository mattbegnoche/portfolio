import { assert } from '../../core/assert';
import type { Span, TextChange } from './managerTypes';

export function appliedChanges(text: string, changes: readonly TextChange[]): string {
  const pieces: string[] = [];
  let at = 0;
  for (const change of changes) {
    assert(change.from >= at, 'Changes ascend and never overlap');
    assert(change.from <= change.to, 'A change starts before it ends');
    assert(change.to <= text.length, 'A change ends inside its text');
    pieces.push(text.slice(at, change.from), change.text);
    at = change.to;
  }
  pieces.push(text.slice(at));
  return pieces.join('');
}

export function disjointChanges(changes: readonly TextChange[]): readonly TextChange[] {
  const sorted = [...changes].sort((first, second) => first.from - second.from || second.to - first.to);
  const kept: TextChange[] = [];
  for (const change of sorted) {
    const last = kept[kept.length - 1];
    if (last !== undefined && change.from < last.to) {
      assert(change.to <= last.to, 'Changes that overlap are nested, never crossing');
      continue;
    }
    kept.push(change);
  }
  return kept;
}

export function wholeLines(source: string, span: Span): Span {
  assert(span.from <= span.to, 'A span starts before it ends');
  assert(span.to <= source.length, 'A span ends inside its source');
  const lineStart = source.lastIndexOf('\n', span.from - 1) + 1;
  const breakAt = source.indexOf('\n', span.to);
  const lineEnd = breakAt === -1 ? source.length : breakAt;
  const before = source.slice(lineStart, span.from);
  const after = source.slice(span.to, lineEnd);
  if (before.trim() !== '' || after.trim() !== '') {
    const spaces = /[ \t]*$/.exec(before)?.[0].length ?? 0;
    return { from: span.from - spaces, to: span.to };
  }
  return { from: lineStart, to: breakAt === -1 ? lineEnd : breakAt + 1 };
}

export function indentAt(source: string, offset: number): string {
  const lineStart = source.lastIndexOf('\n', offset - 1) + 1;
  return /^[ \t]*/.exec(source.slice(lineStart))?.[0] ?? '';
}

export function lineBreakOf(source: string): '\n' | '\r\n' {
  const first = source.indexOf('\n');
  return first > 0 && source.charAt(first - 1) === '\r' ? '\r\n' : '\n';
}
