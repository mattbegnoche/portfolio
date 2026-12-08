import { assert } from '../../../../../shared/core/assert';
import { BOUNDARY_LIMITS } from '../../../../../shared/core/boundary';
import { toRecord } from '../../../../../shared/core/record';
import { inferType, isExpr } from '../../cmsSchema';
import type { CellChange } from '../tableTypes';
import { VALUE_COLUMN } from './localCells';

export interface LocalApply {
  readonly items: readonly unknown[];
  readonly changed: number;
  readonly refused: number;
}

export function applyLocalChanges(items: readonly unknown[], changes: readonly CellChange[]): LocalApply {
  assert(items.length <= BOUNDARY_LIMITS.itemsMax, 'applyLocalChanges: items are bounded');
  const next = [...items];
  let changed = 0;
  let refused = 0;
  for (const change of changes) {
    assert(Number.isSafeInteger(change.row), 'applyLocalChanges: a change names a row');
    assert(change.row >= 0, 'applyLocalChanges: rows start at zero');
    assert(change.row < items.length, 'applyLocalChanges: a change names an existing item');
    const item = next[change.row];
    const current = change.column === VALUE_COLUMN ? item : toRecord(item)?.[change.column];
    if (holdsCode(current)) {
      refused += 1;
      continue;
    }
    if (sameValue(current, change.value)) {
      continue;
    }
    if (change.column === VALUE_COLUMN) {
      next[change.row] = change.value;
      changed += 1;
      continue;
    }
    const record = toRecord(item);
    if (record === undefined) {
      refused += 1;
      continue;
    }
    next[change.row] = { ...record, [change.column]: change.value };
    changed += 1;
  }
  assert(changed + refused <= changes.length, 'applyLocalChanges: each change counts once');
  return { items: changed === 0 ? items : next, changed, refused };
}

export function holdsCode(value: unknown): boolean {
  return isExpr(value) && inferType(value) === 'code';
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
