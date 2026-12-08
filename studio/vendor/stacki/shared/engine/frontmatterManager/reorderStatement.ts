import { assert } from '../../core/assert';
import { indentAt, lineBreakOf, wholeLines } from './textChanges';
import type { FrontmatterInventory, ManagerPlan, Span, TopStatement } from './managerTypes';

export function planMoveImport(source: string, inventory: FrontmatterInventory, move: { readonly from: number; readonly to: number }): ManagerPlan {
  const moving = inventory.imports[move.from];
  const target = inventory.imports[move.to];
  if (moving === undefined || target === undefined) {
    return { ok: false, problem: { code: 'not-found' } };
  }
  if (move.from === move.to) {
    return { ok: false, problem: { code: 'no-change' } };
  }
  return moved(source, { moving: moving.statement, target: target.statement, after: move.to > move.from });
}

export function planMoveVariable(source: string, inventory: FrontmatterInventory, move: { readonly from: string; readonly to: string }): ManagerPlan {
  const moving = inventory.variables.find((variable) => variable.name === move.from);
  const target = inventory.variables.find((variable) => variable.name === move.to);
  if (moving === undefined || target === undefined) {
    return { ok: false, problem: { code: 'not-found' } };
  }
  if (moving.shared) {
    return { ok: false, problem: { code: 'shared-declaration', name: move.from } };
  }
  if (target.shared) {
    return { ok: false, problem: { code: 'shared-declaration', name: move.to } };
  }
  if (moving.statement.from === target.statement.from) {
    return { ok: false, problem: { code: 'no-change' } };
  }
  const after = target.statement.from > moving.statement.from;
  const dependency = orderProblem(inventory.statements, { moving: moving.statement, target: target.statement, after });
  if (dependency !== undefined) {
    return { ok: false, problem: { code: 'order-dependency', ...dependency } };
  }
  return moved(source, { moving: moving.statement, target: target.statement, after });
}

function orderProblem(
  statements: readonly TopStatement[],
  move: { readonly moving: Span; readonly target: Span; readonly after: boolean },
): { readonly reader: string; readonly read: string } | undefined {
  const index = statements.findIndex((statement) => statement.span.from === move.moving.from);
  const targetIndex = statements.findIndex((statement) => statement.span.from === move.target.from);
  assert(index >= 0, 'A moved declaration is one of the statements');
  assert(targetIndex >= 0, 'A move lands beside one of the statements');
  const self = statements[index];
  assert(self !== undefined, 'The moved statement is there');
  const passed = move.after ? statements.slice(index + 1, targetIndex + 1) : statements.slice(targetIndex, index);
  for (const other of passed) {
    if (other.kind === 'import') {
      continue;
    }
    if (move.after) {
      const read = self.declares.find((name) => other.reads.includes(name));
      if (read !== undefined) {
        return { reader: other.declares[0] ?? read, read };
      }
    } else {
      const needed = other.declares.find((name) => self.reads.includes(name));
      if (needed !== undefined && other.kind !== 'function') {
        return { reader: self.declares[0] ?? needed, read: needed };
      }
    }
  }
  return undefined;
}

function moved(source: string, move: { readonly moving: Span; readonly target: Span; readonly after: boolean }): ManagerPlan {
  const cut = wholeLines(source, move.moving);
  const place = wholeLines(source, move.target);
  if (cut.from === place.from) {
    return { ok: false, problem: { code: 'no-change' } };
  }
  const indent = indentAt(source, move.target.from);
  const breakText = lineBreakOf(source);
  const body = source.slice(move.moving.from, move.moving.to);
  const lines = source.slice(cut.from, cut.to);
  const text = lines.endsWith('\n') ? lines : `${indent}${body}${breakText}`;
  const insertAt = move.after ? place.to : place.from;
  const insert = move.after && !source.slice(0, place.to).endsWith('\n') ? `${breakText}${text.replace(/\r?\n$/, '')}` : text;
  const changes = [
    { from: cut.from, to: cut.to, text: '' },
    { from: insertAt, to: insertAt, text: insert },
  ].sort((first, second) => first.from - second.from || first.to - second.to);
  return { ok: true, changes };
}
