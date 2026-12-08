
import { assert } from '../../../core/assert';
import type { ParsedTable } from './csvTypes';

const FORMULA_START = /^[=+\-@\t\r]/;
const SIGNED_NUMBER = /^[+-]\d+(?:\.\d+)?$/;

export function looksLikeCsvFormula(value: string): boolean {
  if (!FORMULA_START.test(value)) {
    return false;
  }
  return !SIGNED_NUMBER.test(value);
}

export function csvFormulaCells(table: Pick<ParsedTable, 'rows'>): readonly { readonly row: number; readonly column: number }[] {
  const cells: { readonly row: number; readonly column: number }[] = [];
  table.rows.forEach((row, rowIndex) => {
    row.cells.forEach((value, column) => {
      if (looksLikeCsvFormula(value)) {
        cells.push({ row: rowIndex, column });
      }
    });
  });
  assert(cells.length <= table.rows.reduce((total, row) => total + row.cells.length, 0), 'csvFormulaCells: at most one flag per cell');
  return cells;
}
