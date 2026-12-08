import { useEffect, useMemo, useRef } from 'react';
import type { CmsView } from '../../../../../shared/properties/cmsViews';
import type { TableAdapter, TableColumn } from '../tableTypes';
import { queryRows, type QueryResult } from './viewQuery';
import { NAME_COLUMN } from '../tableColumns';

export function useViewQuery(
  adapter: TableAdapter,
  allColumns: readonly TableColumn[],
  shown: readonly TableColumn[],
  input: { readonly query: string; readonly view: CmsView },
): QueryResult {
  const latest = useRef({ adapter, allColumns, shown });
  latest.current = { adapter, allColumns, shown };
  const { view, query } = input;
  const wanted = view.sorts.length > 0 || view.filter.conditions.length > 0 || view.group !== undefined;
  const onWanted = adapter.onValuesWanted;
  useEffect(() => {
    onWanted?.(wanted);
  }, [onWanted, wanted]);
  const count = adapter.rows.length;
  const columnKeys = allColumns.map((column) => column.key).join('\n');
  const shownKeys = shown.map((column) => column.key).join('\n');
  const read = adapter.readCount?.read ?? 0;
  const sorts = JSON.stringify(view.sorts);
  const filter = JSON.stringify(view.filter);
  const group = JSON.stringify(view.group ?? {});
  return useMemo(
    () => {
      const current = latest.current;
      const columnByKey = new Map(current.allColumns.map((column) => [column.key, column]));
      return queryRows(
        {
          rows: current.adapter.rows,
          columns: current.allColumns.map((column) => ({ key: column.key, kind: column.kind })),
          valueOf: (row, column) => {
            if (column.key === NAME_COLUMN) {
              return { kind: 'text', text: current.adapter.rows[row]?.title ?? '' };
            }
            const tableColumn = columnByKey.get(column.key);
            return tableColumn === undefined ? undefined : current.adapter.valueOf(row, tableColumn);
          },
        },
        {
          search: query,
          searchColumns: current.shown.map((column) => column.key).filter((key) => key !== NAME_COLUMN),
          sorts: view.sorts,
          filter: view.filter,
          group: view.group,
        },
      );
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the strings name the view's parts and the rows and columns read through `latest`
    [query, sorts, filter, group, count, columnKeys, shownKeys, read],
  );
}
