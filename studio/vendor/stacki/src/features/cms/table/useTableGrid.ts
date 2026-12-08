import { useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react';
import { assert } from '../../../../shared/core/assert';
import { reportErrorToast } from '../../../ui/errorNotices';
import { useTranslate } from '../../../lib/i18n/useTranslate';
import { editStart, type GridEditing } from './gridEditing';
import { gridKeyAction } from './gridKeys';
import { clampPoint, collapsed, moved, pasteTargets, rangeCells, rangeOf, type GridMove, type GridPoint, type GridSelection } from './gridSelection';
import { cellOf, NAME_COLUMN } from './tableColumns';
import { TABLE_LIMITS } from './tableLimits';
import { planPaste } from './tablePaste';
import type { TableAdapter, TableColumn } from './tableTypes';
import { parseTsv, toTsv } from './tsv';

export type { GridEditing } from './gridEditing';

export type CellFinish = { readonly kind: 'save'; readonly text: string; readonly then: 'down' | 'next' | 'previous' | 'stay' } | { readonly kind: 'cancel' };

export type DraftFinish =
  { readonly kind: 'save'; readonly value: unknown; readonly then: 'down' | 'next' | 'previous' | 'stay' } | { readonly kind: 'cancel' };

export interface GridInput {
  readonly adapter: TableAdapter;
  readonly columns: readonly TableColumn[];
  readonly order: readonly number[];
  readonly coarse: boolean;
}

export function useTableGrid(input: GridInput) {
  const { adapter, columns, order } = input;
  const translate = useTranslate();
  const [selection, setSelection] = useState<GridSelection>(collapsed({ row: 0, column: 0 }));
  const [editing, setEditing] = useState<GridEditing>({ kind: 'none' });
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set());
  const size = { rows: order.length, columns: columns.length };
  useNewRowActive(adapter.rows.length, order, setSelection);
  const active = clampPoint(selection.active, size);
  const range = rangeOf({ active, anchor: clampPoint(selection.anchor, size) });
  const sourceRow = (shown: number) => order[shown];
  const columnAt = (shown: number) => columns[shown];
  const select = (point: GridPoint, how: { readonly extend: boolean }) =>
    setSelection((previous) => (how.extend ? { active: point, anchor: previous.anchor } : collapsed(point)));
  const reveal = useRef(false);
  const move = (direction: GridMove, how: { readonly extend: boolean }) => {
    reveal.current = true;
    select(moved(active, direction, size), how);
  };
  const moveAfter = (at: GridPoint, then: 'down' | 'next' | 'previous' | 'stay') => {
    if (then !== 'stay') {
      reveal.current = true;
      select(moved(at, then, size), { extend: false });
    }
  };

  const pasteSource = () => ({
    rows: adapter.rows,
    shownRows: order,
    shownColumns: columns,
    cell: (row: number, column: TableColumn) => cellOf(adapter, row, column),
    parse: adapter.parse,
    reasons: { notPasteable: translate('cms.table.notPasteable'), duplicate: translate('cms.table.duplicate') },
  });

  const readOnly = adapter.access.kind === 'read';

  const beginEdit = (at: GridPoint, typed: string | undefined) => {
    if (readOnly) {
      return;
    }
    const row = sourceRow(at.row);
    const column = columnAt(at.column);
    if (row === undefined || column === undefined) {
      return;
    }
    const start = editStart(cellOf(adapter, row, column), {
      at,
      row,
      column: column.key,
      nameColumn: column.key === NAME_COLUMN,
      typed,
      coarse: input.coarse,
      text: () => adapter.inlineText(row, column),
    });
    switch (start.kind) {
      case 'toggle':
        adapter.apply([{ row, column: column.key, value: adapter.toggled(row, column) }]);
        return;
      case 'open':
        adapter.openItem(row);
        return;
      case 'none':
        return;
      case 'inline':
      case 'longtext':
      case 'choice':
      case 'sheet':
      case 'bulk':
        setEditing(start);
        return;
      default: {
        const exhaustive: never = start;
        return exhaustive;
      }
    }
  };

  const saveText = (at: GridPoint, text: string) => {
    const row = sourceRow(at.row);
    const column = columnAt(at.column);
    assert(row !== undefined, 'saveText: the edited row is shown');
    assert(column !== undefined, 'saveText: the edited column is shown');
    if (text === adapter.inlineText(row, column)) {
      return;
    }
    const plan = planPaste([{ row: at.row, column: at.column, text }], pasteSource());
    if (plan.changes.length > 0) {
      adapter.apply(plan.changes);
    } else {
      reportErrorToast(translate('cms.table.notSaved', { field: column.label, reason: plan.reason ?? '' }));
    }
  };

  const finishCell = (finish: CellFinish) => {
    if (editing.kind !== 'inline' && editing.kind !== 'longtext' && editing.kind !== 'choice') {
      return;
    }
    if (readOnly) {
      setEditing({ kind: 'none' });
      return;
    }
    const at = editing.at;
    setEditing({ kind: 'none' });
    if (finish.kind === 'cancel') {
      return;
    }
    saveText(at, finish.text);
    moveAfter(at, finish.then);
  };

  const finishDraft = (finish: DraftFinish) => {
    if (editing.kind !== 'sheet') {
      return;
    }
    if (readOnly) {
      setEditing({ kind: 'none' });
      return;
    }
    const { at, row } = editing;
    const column = columns.find((candidate) => candidate.key === editing.column);
    setEditing({ kind: 'none' });
    if (finish.kind === 'cancel' || column === undefined || row >= adapter.rows.length) {
      return;
    }
    if (!sameValue(finish.value, adapter.editValue(row, column))) {
      const checkedValue = adapter.checkValue(row, column, finish.value);
      if (checkedValue.ok) {
        adapter.commitEdit(row, column, checkedValue.value);
      } else {
        reportErrorToast(translate('cms.table.notSaved', { field: column.label, reason: checkedValue.error }));
      }
    }
    moveAfter(at, finish.then);
  };

  const clearRange = () => {
    if (readOnly) {
      return;
    }
    const targets = pasteTargets([['']], range, size).filter((target) => {
      const row = sourceRow(target.row);
      const column = columnAt(target.column);
      if (row === undefined || column === undefined) {
        return false;
      }
      const state = cellOf(adapter, row, column);
      return state.pasteable && state.edit !== 'toggle' && state.edit !== 'locked' && state.text !== '';
    });
    if (targets.length === 0) {
      return;
    }
    const plan = planPaste(targets, pasteSource());
    if (plan.changes.length > 0) {
      adapter.apply(plan.changes);
    }
    if (plan.refused > 0) {
      reportErrorToast(translate('cms.table.pasteRefused', { count: plan.refused, reason: plan.reason ?? '' }));
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (editing.kind !== 'none' || event.target !== event.currentTarget) {
      return;
    }
    const action = gridKeyAction(event);
    switch (action.kind) {
      case 'none':
        return;
      case 'move':
        if (action.move === 'next' && active.row === size.rows - 1 && active.column === size.columns - 1) {
          return;
        }
        if (action.move === 'previous' && active.row === 0 && active.column === 0) {
          return;
        }
        move(action.move, { extend: action.extend });
        break;
      case 'edit':
        beginEdit(active, undefined);
        break;
      case 'type':
        beginEdit(active, action.text);
        break;
      case 'toggle': {
        const row = sourceRow(active.row);
        const column = columnAt(active.column);
        if (row !== undefined && column !== undefined && cellOf(adapter, row, column).edit === 'toggle') {
          beginEdit(active, undefined);
        } else {
          return;
        }
        break;
      }
      case 'collapse':
        setSelection(collapsed(active));
        break;
      case 'clear':
        clearRange();
        break;
      default: {
        const exhaustive: never = action;
        return exhaustive;
      }
    }
    event.preventDefault();
  };

  const onCopy = (event: ClipboardEvent<HTMLElement>) => {
    if (editing.kind !== 'none') {
      return;
    }
    if (rangeCells(range) > TABLE_LIMITS.copyCellsMax) {
      reportErrorToast(translate('cms.table.tooLarge'));
      event.preventDefault();
      return;
    }
    const block: string[][] = [];
    for (let shown = range.rowFirst; shown <= range.rowLast; shown++) {
      const row = sourceRow(shown);
      const line: string[] = [];
      for (let index = range.columnFirst; index <= range.columnLast; index++) {
        const column = columnAt(index);
        line.push(row === undefined || column === undefined ? '' : (cellOf(adapter, row, column).text ?? ''));
      }
      block.push(line);
    }
    event.clipboardData.setData('text/plain', toTsv(block));
    event.preventDefault();
  };

  const onPaste = (event: ClipboardEvent<HTMLElement>) => {
    if (editing.kind !== 'none' || size.rows === 0) {
      return;
    }
    event.preventDefault();
    if (readOnly) {
      reportErrorToast(translate('cmsSources.readOnly.refused'));
      return;
    }
    const block = parseTsv(event.clipboardData.getData('text/plain'));
    const targets = block.ok ? pasteTargets(block.value, range, size) : undefined;
    if (targets === undefined || targets.length > TABLE_LIMITS.pasteCellsMax) {
      reportErrorToast(translate('cms.table.tooLarge'));
      return;
    }
    const plan = planPaste(targets, pasteSource());
    if (plan.changes.length > 0) {
      adapter.apply(plan.changes);
    }
    if (plan.refused > 0) {
      reportErrorToast(translate('cms.table.pasteRefused', { count: plan.refused, reason: plan.reason ?? '' }));
    }
  };

  return {
    takeReveal: () => {
      const wanted = reveal.current;
      reveal.current = false;
      return wanted;
    },
    size,
    readOnly,
    active,
    range,
    select,
    editing,
    setEditing,
    beginEdit,
    finishCell,
    finishDraft,
    checked,
    setChecked,
    onKeyDown,
    onCopy,
    onPaste,
  };
}

function sameValue(left: unknown, right: unknown): boolean {
  if (left === right) {
    return true;
  }
  if (typeof left !== 'object' || typeof right !== 'object' || left === null || right === null) {
    return false;
  }
  return JSON.stringify(left) === JSON.stringify(right);
}

function useNewRowActive(count: number, order: readonly number[], setSelection: (selection: GridSelection) => void): void {
  const previous = useRef(count);
  useEffect(() => {
    const added = count === previous.current + 1;
    previous.current = count;
    if (added) {
      const shown = order.indexOf(count - 1);
      if (shown >= 0) {
        setSelection(collapsed({ row: shown, column: 0 }));
      }
    }
  }, [count, order, setSelection]);
}
