import { assert } from '../../../shared/core/assert';
import { err, ok, type Result } from '../../../shared/core/result';
import { cellText, CSV_FIELD_TYPES, type CsvFieldType } from '../../../shared/properties/cmsSources/csvFields';
import type { CellInput, CsvGesture } from '../../../shared/properties/cmsSources/csvSourceContract';
import { editCsv, type CsvEdit } from '../../../shared/properties/dataSources/csv/csvEdit';
import { csvEntries } from '../../../shared/properties/dataSources/csv/csvEntries';
import { csvFieldKeys, csvSlugOf } from '../../../shared/properties/dataSources/csv/csvFieldKeys';
import { csvProblem } from '../../../shared/properties/dataSources/csv/csvProblems';
import type { CsvProblem, ParsedTable } from '../../../shared/properties/dataSources/csv/csvTypes';
import { writeCsv } from '../../../shared/properties/dataSources/csv/csvWrite';
import { addSchemaField, removeSchemaField, renameIdColumn, renameSchemaField, type ConfigRefusal } from './csvConfigPatch';
import type { CsvSourceOptions, ReadTable } from './csvTable';

export type GestureProblem =
  | { readonly kind: 'csv'; readonly problem: CsvProblem }
  | { readonly kind: 'address-unsafe'; readonly value: string; readonly suggestion: string }
  | { readonly kind: 'address-column' }
  | { readonly kind: 'keys-change' }
  | { readonly kind: 'row-gone' }
  | { readonly kind: 'field-gone' }
  | { readonly kind: 'config'; readonly refusal: ConfigRefusal };

export interface GestureResult {
  readonly csv: string;
  readonly config: string | undefined;
  readonly addedRow: string | undefined;
}

export interface GestureTarget {
  readonly read: ReadTable;
  readonly options: CsvSourceOptions;
  readonly collection: string;
  readonly documentId: (entryId: string) => string;
  readonly config: { readonly text: string; readonly path: string } | undefined;
}

export function planGesture(target: GestureTarget, gesture: CsvGesture): Result<GestureResult, GestureProblem> {
  const rows = rowIndexes(target);
  if (!rows.ok) {
    return rows;
  }
  switch (gesture.kind) {
    case 'cells':
      return rowGesture(target, cellEdits(target, rows.value, gesture.cells), undefined);
    case 'add-row':
      return addRow(target, gesture.values);
    case 'remove-rows':
      return rowGesture(target, removals(rows.value, gesture.rows), undefined);
    case 'move-row':
      return rowGesture(target, moveEdit(rows.value, gesture.row, gesture.before), undefined);
    case 'add-column':
    case 'rename-column':
    case 'remove-column':
    case 'move-column':
      return columnGesture(target, gesture);
    default: {
      const exhaustive: never = gesture;
      return exhaustive;
    }
  }
}

function rowIndexes(target: GestureTarget): Result<ReadonlyMap<string, number>, GestureProblem> {
  const entries = csvEntries(target.read.table, target.options.idColumn);
  if (!entries.ok) {
    return err({ kind: 'csv', problem: entries.error });
  }
  const indexes = new Map(entries.value.map((entry, row) => [target.documentId(entry.id), row]));
  assert(indexes.size === target.read.table.rows.length, 'Every row has its own document id');
  return ok(indexes);
}

function columnOf(target: GestureTarget, field: string): number | undefined {
  const index = target.read.keys.indexOf(field);
  return index === -1 ? undefined : index;
}

function idIndex(target: GestureTarget): number {
  const index = target.read.table.columns.findIndex((column) => column.name === target.options.idColumn);
  assert(index !== -1, 'A readable source has its address column');
  return index;
}

function cellEdits(
  target: GestureTarget,
  rows: ReadonlyMap<string, number>,
  cells: Extract<CsvGesture, { kind: 'cells' }>['cells'],
): Result<readonly CsvEdit[], GestureProblem> {
  const edits: CsvEdit[] = [];
  const address = idIndex(target);
  for (const cell of cells) {
    const row = rows.get(cell.row);
    if (row === undefined) {
      return err({ kind: 'row-gone' });
    }
    const column = columnOf(target, cell.field);
    if (column === undefined) {
      return err({ kind: 'field-gone' });
    }
    const previous = target.read.table.rows[row]?.cells[column] ?? '';
    const value = written(cell.value, previous);
    if (!value.ok) {
      return value;
    }
    if (column === address && value.value !== previous && value.value !== '') {
      const safe = safeAddress(value.value);
      if (!safe.ok) {
        return safe;
      }
    }
    if (value.value !== previous) {
      edits.push({ kind: 'set-cell', row, column, value: value.value });
    }
  }
  return ok(edits);
}

function written(value: CellInput, previous: string): Result<string, GestureProblem> {
  try {
    return ok(cellText(value, previous));
  } catch {
    return err({ kind: 'field-gone' });
  }
}

function safeAddress(value: string): Result<string, GestureProblem> {
  const slug = csvSlugOf(value);
  if (slug === '' || slug !== value) {
    return err({ kind: 'address-unsafe', value, suggestion: slug });
  }
  return ok(value);
}

function removals(rows: ReadonlyMap<string, number>, ids: readonly string[]): Result<readonly CsvEdit[], GestureProblem> {
  const indexes: number[] = [];
  for (const id of ids) {
    const row = rows.get(id);
    if (row === undefined) {
      return err({ kind: 'row-gone' });
    }
    indexes.push(row);
  }
  const ordered = [...new Set(indexes)].sort((left, right) => right - left);
  return ok(ordered.map((row): CsvEdit => ({ kind: 'remove-row', row })));
}

function moveEdit(rows: ReadonlyMap<string, number>, id: string, before: string | undefined): Result<readonly CsvEdit[], GestureProblem> {
  const from = rows.get(id);
  if (from === undefined) {
    return err({ kind: 'row-gone' });
  }
  const target = before === undefined ? rows.size : rows.get(before);
  if (target === undefined) {
    return err({ kind: 'row-gone' });
  }
  const to = Math.min(target > from ? target - 1 : target, rows.size - 1);
  return ok(to === from ? [] : [{ kind: 'move-row', from, to }]);
}

function rowGesture(
  target: GestureTarget,
  edits: Result<readonly CsvEdit[], GestureProblem>,
  addedRow: string | undefined,
): Result<GestureResult, GestureProblem> {
  if (!edits.ok) {
    return edits;
  }
  const edited = editCsv(target.read.table, edits.value);
  if (!edited.ok) {
    return err({ kind: 'csv', problem: edited.error });
  }
  const checked = addressesHold(edited.value, target.options.idColumn);
  if (!checked.ok) {
    return checked;
  }
  return ok({ csv: edits.value.length === 0 ? target.read.text : writeCsv(edited.value), config: undefined, addedRow });
}

function addressesHold(table: ParsedTable, idColumn: string): Result<void, GestureProblem> {
  const entries = csvEntries(table, idColumn);
  return entries.ok ? ok(undefined) : err({ kind: 'csv', problem: entries.error });
}

function addRow(target: GestureTarget, values: Extract<CsvGesture, { kind: 'add-row' }>['values']): Result<GestureResult, GestureProblem> {
  const { table } = target.read;
  const cells = table.columns.map(() => '');
  for (const each of values) {
    const column = columnOf(target, each.field);
    if (column === undefined) {
      return err({ kind: 'field-gone' });
    }
    const value = written(each.value, '');
    if (!value.ok) {
      return value;
    }
    cells[column] = value.value;
  }
  const address = idIndex(target);
  const taken = new Set(table.rows.map((row) => csvSlugOf(row.cells[address] ?? '')));
  const given = cells[address] ?? '';
  if (given === '') {
    cells[address] = freeAddress(taken);
  } else {
    const safe = safeAddress(given);
    if (!safe.ok) {
      return safe;
    }
  }
  const named = ['title', 'name'].map((key) => target.read.keys.indexOf(key)).find((index) => index !== -1 && index !== address);
  if (named !== undefined && cells[named] === '') {
    cells[named] = 'Untitled';
  }
  const id = cells[address] ?? '';
  assert(id !== '', 'A new row has a page address');
  return rowGesture(target, ok([{ kind: 'insert-row', at: table.rows.length, values: cells }]), id);
}

const ADDRESSES_MAX = 1000;

function freeAddress(taken: ReadonlySet<string>): string {
  for (let index = 1; index <= ADDRESSES_MAX; index += 1) {
    const address = index === 1 ? 'untitled' : `untitled-${index}`;
    if (!taken.has(address)) {
      return address;
    }
  }
  throw new Error('Rename some untitled rows before adding another.');
}


type ColumnGesture = Extract<CsvGesture, { kind: 'add-column' | 'rename-column' | 'remove-column' | 'move-column' }>;

function columnGesture(target: GestureTarget, gesture: ColumnGesture): Result<GestureResult, GestureProblem> {
  if (target.read.table.dialect.header === 'none') {
    return err({ kind: 'csv', problem: csvProblem('edit-no-header', undefined) });
  }
  const config = target.config;
  if (config === undefined) {
    return err({ kind: 'config', refusal: 'config-code' });
  }
  const planned = columnEdit(target, gesture);
  if (!planned.ok) {
    return planned;
  }
  const edited = editCsv(target.read.table, [planned.value.edit]);
  if (!edited.ok) {
    return err({ kind: 'csv', problem: edited.error });
  }
  const names = edited.value.columns.map((column) => column.name);
  const keys = csvFieldKeys(names);
  if (!keysKept(target.read.keys, keys, planned.value)) {
    return err({ kind: 'keys-change' });
  }
  const idColumn = planned.value.idColumn ?? target.options.idColumn;
  const checked = addressesHold(edited.value, idColumn);
  if (!checked.ok) {
    return checked;
  }
  const schema = planned.value.schema(config.text, config.path, keys);
  if (!schema.ok) {
    return err({ kind: 'config', refusal: schema.error });
  }
  return ok({ csv: writeCsv(edited.value), config: schema.value, addedRow: undefined });
}

interface ColumnPlan {
  readonly edit: CsvEdit;
  readonly kept: readonly (number | undefined)[];
  readonly renamed: number | undefined;
  readonly idColumn: string | undefined;
  readonly schema: (text: string, path: string, keys: readonly string[]) => Result<string, ConfigRefusal>;
}

function columnEdit(target: GestureTarget, gesture: ColumnGesture): Result<ColumnPlan, GestureProblem> {
  const count = target.read.table.columns.length;
  const places = Array.from({ length: count }, (_, index) => index);
  if (gesture.kind === 'add-column') {
    const beside = gesture.beside === undefined ? undefined : columnOf(target, gesture.beside.field);
    if (gesture.beside !== undefined && beside === undefined) {
      return err({ kind: 'field-gone' });
    }
    const at = beside === undefined ? count : gesture.beside?.side === 'left' ? beside : beside + 1;
    const type: CsvFieldType = CSV_FIELD_TYPES.includes(gesture.type) ? gesture.type : 'text';
    return ok({
      edit: { kind: 'insert-column', at, name: gesture.name, fill: '' },
      kept: places.map((index) => (index < at ? index : index + 1)),
      renamed: undefined,
      idColumn: undefined,
      schema: (text, path, keys) => {
        const key = keys[at];
        assert(key !== undefined, 'An added column has a field key');
        return addSchemaField(text, path, target.collection, { key, type, optional: true });
      },
    });
  }
  const column = columnOf(target, gesture.field);
  if (column === undefined) {
    return err({ kind: 'field-gone' });
  }
  const isAddress = column === idIndex(target);
  switch (gesture.kind) {
    case 'rename-column':
      return ok({
        edit: { kind: 'rename-column', column, name: gesture.name },
        kept: places,
        renamed: column,
        idColumn: isAddress ? gesture.name.trim() : undefined,
        schema: (text, _path, keys) => {
          const to = keys[column];
          assert(to !== undefined, 'A renamed column keeps a field key');
          const renamed = renameSchemaField(text, target.collection, gesture.field, to);
          return renamed.ok && isAddress ? renameIdColumn(renamed.value, target.collection, target.options.idColumn, gesture.name.trim()) : renamed;
        },
      });
    case 'remove-column':
      if (isAddress) {
        return err({ kind: 'address-column' });
      }
      return ok({
        edit: { kind: 'remove-column', column },
        kept: places.map((index) => (index < column ? index : index === column ? undefined : index - 1)),
        renamed: undefined,
        idColumn: undefined,
        schema: (text) => removeSchemaField(text, target.collection, gesture.field),
      });
    case 'move-column': {
      const to = gesture.direction === 'left' ? column - 1 : column + 1;
      if (to < 0 || to >= count) {
        return err({ kind: 'csv', problem: csvProblem('edit-column-missing', undefined) });
      }
      const order = places.filter((index) => index !== column);
      order.splice(to, 0, column);
      return ok({
        edit: { kind: 'move-column', from: column, to },
        kept: places.map((index) => order.indexOf(index)),
        renamed: undefined,
        idColumn: undefined,
        schema: (text) => ok(text),
      });
    }
    default: {
      const exhaustive: never = gesture;
      return exhaustive;
    }
  }
}

function keysKept(before: readonly string[], after: readonly string[], plan: Pick<ColumnPlan, 'kept' | 'renamed'>): boolean {
  return before.every((key, index) => {
    const place = plan.kept[index];
    return place === undefined || index === plan.renamed || after[place] === key;
  });
}
