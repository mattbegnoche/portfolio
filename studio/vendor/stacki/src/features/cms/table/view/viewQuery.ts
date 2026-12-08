import { assert } from '../../../../../shared/core/assert';
import type { CmsViewDirection, CmsViewFilter, CmsViewSort } from '../../../../../shared/properties/cmsViews';
import { activeConditions, passes, type FilterColumn } from './viewFilter';
import { isEmptyValue, timeOf, valueText, type CellValue } from './viewValues';

export const QUERY_ROWS_MAX = 100_000;

export interface QueryRow {
  readonly index: number;
  readonly title: string;
}

export interface QuerySource {
  readonly rows: readonly QueryRow[];
  readonly columns: readonly FilterColumn[];
  readonly valueOf: (row: number, column: FilterColumn) => CellValue | undefined;
}

export interface QueryView {
  readonly search: string;
  readonly searchColumns: readonly string[];
  readonly sorts: readonly CmsViewSort[];
  readonly filter: CmsViewFilter;
  readonly group: CmsViewSort | undefined;
}

export interface QueryGroup {
  readonly label: string;
  readonly first: number;
  readonly count: number;
}

export interface QueryResult {
  readonly order: readonly number[];
  readonly groups: readonly QueryGroup[] | undefined;
  readonly unread: number;
}

export function queryRows(source: QuerySource, view: QueryView): QueryResult {
  assert(source.rows.length <= QUERY_ROWS_MAX, 'queryRows: rows are bounded');
  const columns = new Map(source.columns.map((column) => [column.key, column]));
  const conditions = activeConditions(view.filter, columns);
  const sorts = view.sorts.filter((sort) => columns.has(sort.field));
  const group = view.group !== undefined && columns.has(view.group.field) ? view.group : undefined;
  const needed = new Set([...conditions.map((condition) => condition.field), ...sorts.map((sort) => sort.field), ...(group ? [group.field] : [])]);
  const searchColumns = view.searchColumns.map((key) => columns.get(key)).filter((column): column is FilterColumn => column !== undefined);
  const words = view.search.trim().toLocaleLowerCase();
  let unread = 0;
  const kept: number[] = [];
  for (const row of source.rows) {
    const valueOf = (column: FilterColumn) => source.valueOf(row.index, column);
    if (words !== '' && !matchesSearch(row, words, searchColumns, valueOf)) {
      continue;
    }
    if (!passes(conditions, view.filter.conjunction, columns, valueOf)) {
      continue;
    }
    if ([...needed].some((key) => valueOf(columns.get(key) ?? { key, kind: 'other' }) === undefined)) {
      unread += 1;
    }
    kept.push(row.index);
  }
  const keyed = sortKeys(source, kept, [...(group ? [group] : []), ...sorts], columns);
  const order = [...kept].sort((left, right) => compareRows(keyed, left, right));
  assert(order.length === kept.length, 'queryRows: sorting keeps every row');
  const groups = group === undefined ? undefined : groupsOf(order, (row) => keyed.get(row)?.[0]);
  assert(groups === undefined || groups.reduce((sum, entry) => sum + entry.count, 0) === order.length, 'queryRows: every row is in one group');
  return { order, groups, unread };
}

function matchesSearch(row: QueryRow, words: string, columns: readonly FilterColumn[], valueOf: (column: FilterColumn) => CellValue | undefined): boolean {
  if (row.title.toLocaleLowerCase().includes(words)) {
    return true;
  }
  return columns.some((column) => {
    const value = valueOf(column);
    return value !== undefined && valueText(value).toLocaleLowerCase().includes(words);
  });
}

interface SortKey {
  readonly empty: boolean;
  readonly number: number | undefined;
  readonly text: string;
  readonly direction: CmsViewDirection;
}

function sortKeys(
  source: QuerySource,
  rows: readonly number[],
  sorts: readonly CmsViewSort[],
  columns: ReadonlyMap<string, FilterColumn>,
): ReadonlyMap<number, readonly SortKey[]> {
  const keys = new Map<number, readonly SortKey[]>();
  for (const row of rows) {
    keys.set(
      row,
      sorts.map((sort) => {
        const column = columns.get(sort.field);
        assert(column !== undefined, 'sortKeys: a sort names a column');
        return keyOf(source.valueOf(row, column), column, sort.direction);
      }),
    );
  }
  return keys;
}

function keyOf(value: CellValue | undefined, column: FilterColumn, direction: CmsViewDirection): SortKey {
  if (value === undefined || isEmptyValue(value)) {
    return { empty: true, number: undefined, text: '', direction };
  }
  const text = valueText(value);
  if (value.kind === 'number') {
    return { empty: false, number: value.number, text, direction };
  }
  if (value.kind === 'boolean') {
    return { empty: false, number: value.value ? 1 : 0, text, direction };
  }
  if (column.kind === 'date') {
    return { empty: false, number: timeOf(text), text, direction };
  }
  return { empty: false, number: undefined, text, direction };
}

const COLLATOR = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

function compareRows(keys: ReadonlyMap<number, readonly SortKey[]>, left: number, right: number): number {
  const leftKeys = keys.get(left) ?? [];
  const rightKeys = keys.get(right) ?? [];
  for (let index = 0; index < leftKeys.length; index++) {
    const compared = compareKey(leftKeys[index], rightKeys[index]);
    if (compared !== 0) {
      return compared;
    }
  }
  return left - right;
}

function compareKey(left: SortKey | undefined, right: SortKey | undefined): number {
  if (left === undefined || right === undefined) {
    return 0;
  }
  if (left.empty || right.empty) {
    return left.empty === right.empty ? 0 : left.empty ? 1 : -1;
  }
  const sign = left.direction === 'ascending' ? 1 : -1;
  if (left.number !== undefined && right.number !== undefined) {
    return Math.sign(left.number - right.number) * sign;
  }
  const compared = COLLATOR.compare(left.text, right.text);
  if (compared !== 0) {
    return compared * sign;
  }
  return (left.text < right.text ? -1 : left.text > right.text ? 1 : 0) * sign;
}

function groupsOf(order: readonly number[], keyOfRow: (row: number) => SortKey | undefined): readonly QueryGroup[] {
  const groups: QueryGroup[] = [];
  let start = 0;
  for (let position = 1; position <= order.length; position++) {
    const previous = keyOfRow(order[position - 1] ?? -1);
    const current = position < order.length ? keyOfRow(order[position] ?? -1) : undefined;
    if (position === order.length || !sameGroup(previous, current)) {
      groups.push({ label: previous === undefined || previous.empty ? '' : previous.text, first: start, count: position - start });
      start = position;
    }
  }
  return order.length === 0 ? [] : groups;
}

function sameGroup(left: SortKey | undefined, right: SortKey | undefined): boolean {
  if (left === undefined || right === undefined) {
    return left === right;
  }
  if (left.empty || right.empty) {
    return left.empty === right.empty;
  }
  return left.text === right.text;
}
