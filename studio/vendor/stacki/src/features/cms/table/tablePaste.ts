import { assert } from '../../../../shared/core/assert';
import type { PasteTarget } from './gridSelection';
import { TABLE_LIMITS } from './tableLimits';
import type { CellChange, CellState, ParsedCell, TableColumn, TableRow } from './tableTypes';

export interface PastePlan {
  readonly changes: readonly CellChange[];
  readonly refused: number;
  readonly reason: string | undefined;
}

export interface PasteSource {
  readonly rows: readonly TableRow[];
  readonly shownRows: readonly number[];
  readonly shownColumns: readonly TableColumn[];
  readonly cell: (row: number, column: TableColumn) => CellState;
  readonly parse: (row: number, column: TableColumn, text: string) => ParsedCell;
  readonly reasons: { readonly notPasteable: string; readonly duplicate: string };
}

export function planPaste(targets: readonly PasteTarget[], source: PasteSource): PastePlan {
  assert(targets.length <= TABLE_LIMITS.pasteCellsMax, 'planPaste: a paste is bounded before it is planned');
  const changes: CellChange[] = [];
  let refused = 0;
  let reason: string | undefined;
  const refuse = (why: string) => {
    refused += 1;
    reason ??= why;
  };
  const unique = new UniqueValues(source);
  for (const target of targets) {
    const row = source.shownRows[target.row];
    const column = source.shownColumns[target.column];
    assert(row !== undefined, 'planPaste: a target row is shown');
    assert(column !== undefined, 'planPaste: a target column is shown');
    const state = source.cell(row, column);
    if (!state.pasteable || state.loading) {
      refuse(source.reasons.notPasteable);
      continue;
    }
    const parsed = source.parse(row, column, target.text);
    if (!parsed.ok) {
      refuse(parsed.error);
      continue;
    }
    if (column.unique && !unique.claim(column, row, target.text)) {
      refuse(source.reasons.duplicate);
      continue;
    }
    changes.push({ row, column: column.key, value: parsed.value });
  }
  assert(changes.length + refused === targets.length, 'planPaste: every target is written or refused');
  return { changes, refused, reason };
}

class UniqueValues {
  private readonly taken = new Map<string, Map<string, number>>();
  constructor(private readonly source: PasteSource) {}

  claim(column: TableColumn, row: number, text: string): boolean {
    const value = text.trim();
    if (value === '') {
      return true;
    }
    const taken = this.takenIn(column);
    const holder = taken.get(value);
    if (holder !== undefined && holder !== row) {
      return false;
    }
    taken.set(value, row);
    assert(taken.get(value) === row, 'UniqueValues: a claimed value is held by its row');
    return true;
  }

  private takenIn(column: TableColumn): Map<string, number> {
    const kept = this.taken.get(column.key);
    if (kept !== undefined) {
      return kept;
    }
    const taken = new Map<string, number>();
    for (const row of this.source.rows) {
      const text = this.source.cell(row.index, column).text?.trim();
      if (text !== undefined && text !== '') {
        taken.set(text, row.index);
      }
    }
    this.taken.set(column.key, taken);
    return taken;
  }
}
