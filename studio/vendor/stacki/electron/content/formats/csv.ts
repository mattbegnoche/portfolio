
import { assert } from '../../../shared/core/assert';
import { editCsv, type CsvEdit } from '../../../shared/properties/dataSources/csv/csvEdit';
import { parseCsv } from '../../../shared/properties/dataSources/csv/csvParse';
import type { CsvDelimiterChoice, ParsedTable } from '../../../shared/properties/dataSources/csv/csvTypes';
import { writeCsv } from '../../../shared/properties/dataSources/csv/csvWrite';

const DELETE = Symbol('delete');

export interface Edit {
  readonly path: readonly (string | number)[];
  readonly value?: unknown;
}

export function tableFormat(delimiter: CsvDelimiterChoice): {
  readonly parseData: (text: string) => Record<string, string>[];
  readonly applyEdits: (text: string, edits: readonly Edit[]) => string;
  readonly DELETE: symbol;
} {
  return {
    parseData: (text) => rowRecords(readTable(text, delimiter)),
    applyEdits: (text, edits) => applyTableEdits(text, edits, delimiter),
    DELETE,
  };
}

const csv = tableFormat('detect');
const parseData = csv.parseData;
const applyEdits = csv.applyEdits;

function readTable(text: string, delimiter: CsvDelimiterChoice): ParsedTable {
  const parsed = parseCsv(text, { delimiter, header: 'first-row' });
  if (!parsed.ok) {
    throw new Error(parsed.error.message);
  }
  return parsed.value;
}

function rowRecords(table: ParsedTable): Record<string, string>[] {
  const records = table.rows.map((row) => Object.fromEntries(table.columns.map((column, index) => [column.name, row.cells[index] ?? ''])));
  assert(records.length === table.rows.length, 'rowRecords: one record per row');
  return records;
}

function applyTableEdits(text: string, edits: readonly Edit[], delimiter: CsvDelimiterChoice): string {
  if (edits.length === 0) {
    return text;
  }
  const table = readTable(text, delimiter);
  const changes = edits.flatMap((edit) => tableEditOf(table, edit));
  if (changes.length === 0) {
    return text;
  }
  const edited = editCsv(table, ordered(changes));
  if (!edited.ok) {
    throw new Error(edited.error.message);
  }
  return writeCsv(edited.value);
}

function tableEditOf(table: ParsedTable, edit: Edit): readonly CsvEdit[] {
  const [row, column] = edit.path;
  if (edit.path.length === 1 && row === table.rows.length) {
    return insertedRow(table, edit.value);
  }
  if (typeof row !== 'number' || row < 0 || row >= table.rows.length) {
    return [];
  }
  if (edit.path.length === 1) {
    return edit.value === DELETE ? [{ kind: 'remove-row', row }] : [];
  }
  const columnIndex = table.columns.findIndex((each) => each.name === String(column));
  if (columnIndex === -1) {
    return [];
  }
  const value = edit.value === DELETE ? '' : String(edit.value ?? '');
  return [{ kind: 'set-cell', row, column: columnIndex, value }];
}

function insertedRow(table: ParsedTable, value: unknown): readonly CsvEdit[] {
  if (typeof value !== 'object' || value === null || Array.isArray(value) || table.columns.length === 0) {
    return [];
  }
  const record: Readonly<Record<string, unknown>> = Object.fromEntries(Object.entries(value));
  const values = table.columns.map((each) => {
    const cell = record[each.name];
    return cell === undefined || cell === null ? '' : String(cell);
  });
  assert(values.length === table.columns.length, 'insertedRow: one value per column');
  return [{ kind: 'insert-row', at: table.rows.length, values }];
}

function ordered(changes: readonly CsvEdit[]): readonly CsvEdit[] {
  const cells = changes.filter((change) => change.kind === 'set-cell');
  const inserts = changes.filter((change) => change.kind === 'insert-row');
  const removals = changes.flatMap((change) => (change.kind === 'remove-row' ? [change.row] : []));
  const unique = [...new Set(removals)].sort((left, right) => right - left);
  return [...cells, ...inserts, ...unique.map((row): CsvEdit => ({ kind: 'remove-row', row }))];
}

export { parseData, applyEdits, DELETE };
