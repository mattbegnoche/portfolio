import { assert } from '../../../core/assert';
import { record, text } from '../../../core/boundary';
import { isCsvFieldType } from '../csvFields';
import {
  boundedList,
  count,
  parseCollectionText,
  parseColumnName,
  parseDelimiter,
  parseHeader,
  parseTablePreview,
  type CsvSourceField,
  type TablePreview,
} from '../csvSourceContract';
import type { TableDelimiter } from '../sourceConfig';
import type { CsvDelimiterChoice, CsvHeaderMode } from '../../dataSources/csv/csvTypes';
import { SHEET_LINK_LIMITS, type SheetLink } from './sheetLink';

export const SHEET_SOURCE_LIMITS = {
  fetchedKeptMsMax: 10 * 60_000,
  fetchedKeptMax: 8,
  linkCharsMax: SHEET_LINK_LIMITS.linkCharsMax,
  columnsMax: 64,
  reviewSnapshotLinesMax: 21,
} as const satisfies Record<string, number>;

export type SnapshotChoice = 'save' | 'none';

export interface SheetSourceSpec {
  readonly collection: string;
  readonly link: string;
  readonly delimiter: TableDelimiter;
  readonly header: CsvHeaderMode;
  readonly idColumn: string;
  readonly fields: readonly CsvSourceField[];
  readonly snapshot: SnapshotChoice;
}

export interface SheetPreviewRequest {
  readonly link: string;
  readonly fetch: 'kept' | 'again';
  readonly delimiter: CsvDelimiterChoice;
  readonly header: CsvHeaderMode;
}

export interface SheetLinkSummary {
  readonly kind: SheetLink['kind'];
  readonly exportUrl: string;
  readonly openUrl: string;
  readonly tab: string | undefined;
}

export interface SheetPreview {
  readonly link: SheetLinkSummary;
  readonly preview: TablePreview;
}

export interface SheetStatus {
  readonly link: SheetLinkSummary;
  readonly fetchedAtMs: number | undefined;
  readonly failedAtMs: number | undefined;
  readonly refresh: 'here' | 'desktop';
  readonly snapshot: string | undefined;
}

export interface SheetRefreshed {
  readonly fetchedAtMs: number;
  readonly rowCount: number;
}

export type SheetRead = { readonly kind: 'preview'; readonly preview: SheetPreviewRequest } | { readonly kind: 'status'; readonly collection: string };

export type SheetEdit =
  | { readonly kind: 'add'; readonly spec: SheetSourceSpec; readonly revision: string }
  | { readonly kind: 'replace-link'; readonly collection: string; readonly link: string; readonly revision: string }
  | { readonly kind: 'refresh'; readonly collection: string };

export type SheetPlanRequest =
  { readonly kind: 'add-sheet'; readonly spec: SheetSourceSpec } | { readonly kind: 'replace-sheet-link'; readonly collection: string; readonly link: string };


export function parseSheetRead(input: unknown): SheetRead {
  const value = record(input);
  if (value['kind'] === 'preview') {
    const preview = record(value['preview']);
    const delimiter = preview['delimiter'];
    const fetch = preview['fetch'];
    if (fetch !== 'kept' && fetch !== 'again') {
      throw new Error('Expected whether to fetch again.');
    }
    return {
      kind: 'preview',
      preview: {
        link: parseLinkText(preview['link']),
        fetch,
        delimiter: delimiter === 'detect' ? 'detect' : parseDelimiter(delimiter),
        header: parseHeader(preview['header']),
      },
    };
  }
  if (value['kind'] === 'status') {
    return { kind: 'status', collection: parseCollectionText(value['collection']) };
  }
  throw new Error('Unknown sheet read.');
}

export function parseSheetEdit(input: unknown, parseRevision: (input: unknown) => string): SheetEdit {
  const value = record(input);
  switch (value['kind']) {
    case 'add':
      return { kind: 'add', spec: parseSheetSourceSpec(value['spec']), revision: parseRevision(value['revision']) };
    case 'replace-link':
      return {
        kind: 'replace-link',
        collection: parseCollectionText(value['collection']),
        link: parseLinkText(value['link']),
        revision: parseRevision(value['revision']),
      };
    case 'refresh':
      return { kind: 'refresh', collection: parseCollectionText(value['collection']) };
    default:
      throw new Error('Unknown sheet change.');
  }
}

export function parseSheetPlanRequest(input: unknown): SheetPlanRequest | undefined {
  const value = record(input);
  if (value['kind'] === 'add-sheet') {
    return { kind: 'add-sheet', spec: parseSheetSourceSpec(value['spec']) };
  }
  if (value['kind'] === 'replace-sheet-link') {
    return { kind: 'replace-sheet-link', collection: parseCollectionText(value['collection']), link: parseLinkText(value['link']) };
  }
  return undefined;
}

export function parseSheetSourceSpec(input: unknown): SheetSourceSpec {
  const value = record(input);
  const fields = boundedList(value['fields'], SHEET_SOURCE_LIMITS.columnsMax).map((each) => {
    const field = record(each);
    const type = field['type'];
    if (!isCsvFieldType(type)) {
      throw new Error('Unknown field type.');
    }
    return { column: parseColumnName(field['column']), type };
  });
  if (fields.length === 0) {
    throw new Error('A sheet needs at least one column.');
  }
  const idColumn = parseColumnName(value['idColumn']);
  if (!fields.some((field) => field.column === idColumn)) {
    throw new Error('The address column is not one of the columns.');
  }
  if (new Set(fields.map((field) => field.column)).size !== fields.length) {
    throw new Error('Two columns share a name.');
  }
  const snapshot = value['snapshot'];
  if (snapshot !== 'save' && snapshot !== 'none') {
    throw new Error('Expected whether to save a copy.');
  }
  const spec: SheetSourceSpec = {
    collection: parseCollectionText(value['collection']),
    link: parseLinkText(value['link']),
    delimiter: parseDelimiter(value['delimiter']),
    header: parseHeader(value['header']),
    idColumn,
    fields,
    snapshot,
  };
  assert(spec.fields.length <= SHEET_SOURCE_LIMITS.columnsMax, 'A sheet spec has bounded columns');
  return spec;
}


export function parseSheetPreview(input: unknown): SheetPreview {
  const value = record(input);
  return { link: parseLinkSummary(value['link']), preview: parseTablePreview(value['preview']) };
}

export function parseSheetStatus(input: unknown): SheetStatus {
  const value = record(input);
  const refresh = value['refresh'];
  if (refresh !== 'here' && refresh !== 'desktop') {
    throw new Error('Unknown refresh place.');
  }
  const snapshot = value['snapshot'];
  return {
    link: parseLinkSummary(value['link']),
    fetchedAtMs: optionalTime(value['fetchedAtMs']),
    failedAtMs: optionalTime(value['failedAtMs']),
    refresh,
    snapshot: snapshot === undefined ? undefined : parseLinkText(snapshot),
  };
}

export function parseSheetRefreshed(input: unknown): SheetRefreshed {
  const value = record(input);
  return { fetchedAtMs: count(value['fetchedAtMs']), rowCount: count(value['rowCount']) };
}

function parseLinkSummary(input: unknown): SheetLinkSummary {
  const value = record(input);
  const kind = value['kind'];
  if (kind !== 'google-sheet' && kind !== 'google-published' && kind !== 'csv-link') {
    throw new Error('Unknown link kind.');
  }
  const exportUrl = httpsText(value['exportUrl']);
  const openUrl = httpsText(value['openUrl']);
  const tab = value['tab'];
  if (tab !== undefined && (typeof tab !== 'string' || !/^\d{1,10}$/.test(tab))) {
    throw new Error('Invalid tab.');
  }
  return { kind, exportUrl, openUrl, tab };
}

function parseLinkText(input: unknown): string {
  const value = text(input);
  if (value.length === 0 || value.length > SHEET_SOURCE_LIMITS.linkCharsMax) {
    throw new Error('A link has 1 to 2048 characters.');
  }
  return value;
}

function httpsText(input: unknown): string {
  const value = parseLinkText(input);
  if (!value.startsWith('https://')) {
    throw new Error('Expected an https link.');
  }
  return value;
}

function optionalTime(input: unknown): number | undefined {
  return input === undefined ? undefined : count(input);
}
