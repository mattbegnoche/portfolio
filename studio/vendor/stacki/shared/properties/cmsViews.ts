import { assert } from '../core/assert';

export const CMS_VIEWS_FILE = '.stacki/cms-views.json';

export const CMS_VIEWS_LIMITS = {
  collectionsMax: 500,
  collectionKeyCharsMax: 400,
  viewsMax: 32,
  idCharsMax: 40,
  nameCharsMax: 80,
  fieldsMax: 128,
  fieldKeyCharsMax: 200,
  sortsMax: 8,
  conditionsMax: 16,
  valuesMax: 50,
  valueCharsMax: 500,
  widthPxMin: 72,
  widthPxMax: 800,
} as const satisfies Record<string, number>;

export const CMS_VIEW_ROW_HEIGHTS = ['short', 'medium', 'tall'] as const;
export type CmsViewRowHeight = (typeof CMS_VIEW_ROW_HEIGHTS)[number];

export const CMS_VIEW_DIRECTIONS = ['ascending', 'descending'] as const;
export type CmsViewDirection = (typeof CMS_VIEW_DIRECTIONS)[number];

export const CMS_VIEW_CONJUNCTIONS = ['and', 'or'] as const;
export type CmsViewConjunction = (typeof CMS_VIEW_CONJUNCTIONS)[number];

export const CMS_VIEW_OPERATORS = [
  'contains',
  'notContains',
  'is',
  'isNot',
  'isEmpty',
  'isNotEmpty',
  'equal',
  'notEqual',
  'less',
  'greater',
  'lessOrEqual',
  'greaterOrEqual',
  'before',
  'after',
  'on',
  'hasAnyOf',
  'hasAllOf',
  'isExactly',
  'checked',
  'unchecked',
] as const;
export type CmsViewOperator = (typeof CMS_VIEW_OPERATORS)[number];

export interface CmsViewSort {
  readonly field: string;
  readonly direction: CmsViewDirection;
}

export interface CmsViewCondition {
  readonly id: string;
  readonly field: string;
  readonly operator: CmsViewOperator;
  readonly value: readonly string[];
}

export interface CmsViewFilter {
  readonly conjunction: CmsViewConjunction;
  readonly conditions: readonly CmsViewCondition[];
}

export interface CmsView {
  readonly id: string;
  readonly name: string;
  readonly order: readonly string[];
  readonly hidden: readonly string[];
  readonly pinned: readonly string[];
  readonly widths: Readonly<Record<string, number>>;
  readonly sorts: readonly CmsViewSort[];
  readonly filter: CmsViewFilter;
  readonly group: CmsViewSort | undefined;
  readonly rowHeight: CmsViewRowHeight;
}

export interface CmsCollectionViews {
  readonly views: readonly CmsView[];
}

export interface CmsViewsFile {
  readonly version: 1;
  readonly collections: Readonly<Record<string, CmsCollectionViews>>;
}

export const EMPTY_CMS_VIEWS: CmsViewsFile = { version: 1, collections: {} };

export const EMPTY_FILTER: CmsViewFilter = { conjunction: 'and', conditions: [] };

export function plainView(id: string, name: string): CmsView {
  assert(id.length > 0, 'plainView: a view has an id');
  assert(name.length > 0, 'plainView: a view has a name');
  return { id, name, order: [], hidden: [], pinned: [], widths: {}, sorts: [], filter: EMPTY_FILTER, group: undefined, rowHeight: 'short' };
}

export function serializeCmsViews(file: CmsViewsFile): string {
  assert(file.version === 1, 'serializeCmsViews: version 1');
  const keys = Object.keys(file.collections);
  assert(keys.length <= CMS_VIEWS_LIMITS.collectionsMax, 'serializeCmsViews: collections are bounded');
  const collections: Record<string, unknown> = {};
  for (const key of [...keys].sort()) {
    const views = file.collections[key]?.views ?? [];
    assert(views.length <= CMS_VIEWS_LIMITS.viewsMax, 'serializeCmsViews: views are bounded');
    if (views.length > 0) {
      collections[key] = { views: views.map(viewRecord) };
    }
  }
  return `${JSON.stringify({ version: 1, collections }, undefined, 2)}\n`;
}

function viewRecord(view: CmsView): Record<string, unknown> {
  const record: Record<string, unknown> = {
    id: view.id,
    name: view.name,
    order: view.order,
    hidden: view.hidden,
    pinned: view.pinned,
    widths: view.widths,
    sorts: view.sorts,
    filter: view.filter,
    rowHeight: view.rowHeight,
  };
  if (view.group !== undefined) {
    record['group'] = view.group;
  }
  return record;
}
