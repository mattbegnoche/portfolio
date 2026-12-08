import { assert } from '../../../../../shared/core/assert';
import type { QueryResult } from './viewQuery';

export type TableLine =
  | { readonly kind: 'group'; readonly group: number; readonly label: string; readonly count: number; readonly folded: boolean }
  | { readonly kind: 'row'; readonly shown: number };

export interface TableLayout {
  readonly order: readonly number[];
  readonly lines: readonly TableLine[];
  readonly lineOf: readonly number[];
}

export function layoutOf(result: QueryResult, folded: ReadonlySet<string>): TableLayout {
  if (result.groups === undefined) {
    const lineOf = result.order.map((_, shown) => shown);
    return { order: result.order, lines: result.order.map((_, shown) => ({ kind: 'row', shown })), lineOf };
  }
  const order: number[] = [];
  const lines: TableLine[] = [];
  const lineOf: number[] = [];
  result.groups.forEach((group, index) => {
    const isFolded = folded.has(group.label);
    lines.push({ kind: 'group', group: index, label: group.label, count: group.count, folded: isFolded });
    if (isFolded) {
      return;
    }
    for (let position = group.first; position < group.first + group.count; position++) {
      const row = result.order[position];
      assert(row !== undefined, 'layoutOf: a group spans shown rows');
      lineOf.push(lines.length);
      lines.push({ kind: 'row', shown: order.length });
      order.push(row);
    }
  });
  assert(lineOf.length === order.length, 'layoutOf: every drawn row has a line');
  assert(lines.length === order.length + result.groups.length, 'layoutOf: one heading per group');
  return { order, lines, lineOf };
}
