import { assert } from '../../../../../shared/core/assert';
import { CMS_VIEWS_LIMITS, type CmsView, type CmsViewCondition, type CmsViewSort } from '../../../../../shared/properties/cmsViews';
import type { TableColumn } from '../tableTypes';

export interface ArrangedColumns {
  readonly columns: readonly TableColumn[];
  readonly pinnedCount: number;
}

export function arrangeColumns(all: readonly TableColumn[], view: CmsView): ArrangedColumns {
  const [title, ...fields] = all;
  assert(title !== undefined, 'arrangeColumns: a table has its title column');
  const ordered = orderedFields(fields, view.order);
  const hidden = new Set(view.hidden);
  const pinned = new Set(view.pinned);
  const shown = ordered.filter((column) => !hidden.has(column.key));
  const pinnedFields = shown.filter((column) => pinned.has(column.key));
  const rest = shown.filter((column) => !pinned.has(column.key));
  const columns = [title, ...pinnedFields, ...rest];
  assert(columns.length === shown.length + 1, 'arrangeColumns: every shown field is drawn once');
  return { columns, pinnedCount: 1 + pinnedFields.length };
}

export function orderedFields(fields: readonly TableColumn[], order: readonly string[]): readonly TableColumn[] {
  const byKey = new Map(fields.map((column) => [column.key, column]));
  const named = order.map((key) => byKey.get(key)).filter((column): column is TableColumn => column !== undefined);
  const namedKeys = new Set(named.map((column) => column.key));
  return [...named, ...fields.filter((column) => !namedKeys.has(column.key))];
}

export interface FittedView {
  readonly view: CmsView;
  readonly dropped: readonly string[];
}

export function fitView(view: CmsView, keys: ReadonlySet<string>, titleKey: string): FittedView {
  const dropped = new Set<string>();
  const known = (key: string) => {
    if (keys.has(key)) {
      return true;
    }
    dropped.add(key);
    return false;
  };
  const fieldOnly = (key: string) => key !== titleKey && known(key);
  const widths: Record<string, number> = {};
  for (const [key, width] of Object.entries(view.widths)) {
    if (known(key)) {
      widths[key] = width;
    }
  }
  const fitted: CmsView = {
    ...view,
    order: view.order.filter(fieldOnly),
    hidden: view.hidden.filter(fieldOnly),
    pinned: view.pinned.filter(fieldOnly),
    widths,
    sorts: view.sorts.filter((sort) => known(sort.field)),
    filter: { ...view.filter, conditions: view.filter.conditions.filter((condition) => known(condition.field)) },
    group: view.group !== undefined && known(view.group.field) ? view.group : undefined,
  };
  assert(fitted.sorts.length <= view.sorts.length, 'fitView: only drops');
  return { view: fitted, dropped: [...dropped].sort() };
}

export function movedField(
  view: CmsView,
  fields: readonly string[],
  move: { readonly key: string; readonly before: string | undefined; readonly pinned: boolean },
): CmsView {
  assert(fields.includes(move.key), 'movedField: the moved field is a field');
  assert(move.before !== move.key, 'movedField: a field is not moved before itself');
  const rest = fields.filter((key) => key !== move.key);
  const at = move.before === undefined ? rest.length : rest.indexOf(move.before);
  const order = [...rest.slice(0, at < 0 ? rest.length : at), move.key, ...rest.slice(at < 0 ? rest.length : at)];
  const pinned = move.pinned ? [...view.pinned.filter((key) => key !== move.key), move.key] : view.pinned.filter((key) => key !== move.key);
  assert(order.length === fields.length, 'movedField: every field keeps its place in the order');
  return { ...view, order, pinned: order.filter((key) => pinned.includes(key)) };
}

export function withHidden(view: CmsView, key: string, how: { readonly hidden: boolean }): CmsView {
  const rest = view.hidden.filter((entry) => entry !== key);
  return { ...view, hidden: how.hidden ? [...rest, key].slice(0, CMS_VIEWS_LIMITS.fieldsMax) : rest };
}

export function withPinned(view: CmsView, key: string, how: { readonly pinned: boolean }): CmsView {
  const rest = view.pinned.filter((entry) => entry !== key);
  return { ...view, pinned: how.pinned ? [...rest, key].slice(0, CMS_VIEWS_LIMITS.fieldsMax) : rest };
}

export function withOnlySort(view: CmsView, sort: CmsViewSort): CmsView {
  return { ...view, sorts: [sort] };
}

export function withCondition(view: CmsView, condition: CmsViewCondition): CmsView {
  if (view.filter.conditions.length >= CMS_VIEWS_LIMITS.conditionsMax) {
    return view;
  }
  return { ...view, filter: { ...view.filter, conditions: [...view.filter.conditions, condition] } };
}

export function withWidth(view: CmsView, key: string, widthPx: number): CmsView {
  const width = Math.round(Math.min(Math.max(widthPx, CMS_VIEWS_LIMITS.widthPxMin), CMS_VIEWS_LIMITS.widthPxMax));
  assert(width >= CMS_VIEWS_LIMITS.widthPxMin, 'withWidth: never narrower than the minimum');
  assert(width <= CMS_VIEWS_LIMITS.widthPxMax, 'withWidth: never wider than the maximum');
  return { ...view, widths: { ...view.widths, [key]: width } };
}

export function freshId(prefix: string, taken: readonly string[]): string {
  for (let attempt = 0; attempt < 16; attempt++) {
    const id = `${prefix}${Math.random().toString(36).slice(2, 8)}`;
    if (!taken.includes(id)) {
      return id;
    }
  }
  const id = `${prefix}${Date.now().toString(36)}${taken.length}`;
  assert(!taken.includes(id), 'freshId: the fallback id is new');
  return id;
}

export function sameView(left: CmsView, right: CmsView): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

export function dropTarget(
  fields: readonly string[],
  pinned: ReadonlySet<string>,
  move: { readonly key: string; readonly index: number },
): { readonly key: string; readonly before: string | undefined; readonly pinned: boolean } {
  assert(fields.includes(move.key), 'dropTarget: the moved field is a field');
  const rest = fields.filter((key) => key !== move.key);
  const index = Math.min(Math.max(move.index, 0), rest.length);
  const pinnedRest = rest.filter((key) => pinned.has(key)).length;
  const isPinned = index < pinnedRest ? true : index > pinnedRest ? false : pinned.has(move.key);
  assert(index <= rest.length, 'dropTarget: the place is among the fields');
  return { key: move.key, before: rest[index], pinned: isPinned };
}
