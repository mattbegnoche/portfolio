import { assert } from '../../../../../shared/core/assert';
import type { CsvFieldType } from '../../../../../shared/properties/cmsSources/csvFields';
import type { PreviewColumn, TablePreview } from '../../../../../shared/properties/cmsSources/csvSourceContract';
import { parseSheetLink } from '../../../../../shared/properties/cmsSources/sheet/sheetLink';
import type { SheetLinkSummary, SheetSourceSpec, SnapshotChoice } from '../../../../../shared/properties/cmsSources/sheet/sheetSourceContract';
import type { CsvDelimiterChoice, CsvHeaderMode } from '../../../../../shared/properties/dataSources/csv/csvTypes';
import { addressesClean, addressGaps, collectionNameOf } from '../csv/csvStepModel';

export interface SheetStepState {
  readonly link: string;
  readonly loadedLink: string | undefined;
  readonly delimiter: CsvDelimiterChoice;
  readonly header: CsvHeaderMode;
  readonly idColumn: string | undefined;
  readonly types: Readonly<Record<string, CsvFieldType>>;
  readonly collection: string;
  readonly snapshot: SnapshotChoice;
}

export const SHEET_START: SheetStepState = {
  link: '',
  loadedLink: undefined,
  delimiter: 'detect',
  header: 'first-row',
  idColumn: undefined,
  types: {},
  collection: '',
  snapshot: 'save',
};

export function linkReady(link: string): boolean {
  return parseSheetLink(link).ok;
}

export function collectionNameOfLink(link: SheetLinkSummary): string | undefined {
  if (link.kind !== 'csv-link') {
    return undefined;
  }
  const file = new URL(link.exportUrl).pathname.split('/').pop() ?? '';
  return collectionNameOf(decodeURIComponent(file).replace(/\.(csv|tsv|txt)$/i, ''));
}

export function snapshotFileOf(collection: string): string | undefined {
  const name = collectionNameOf(collection);
  return name === undefined ? undefined : `src/data/${name}.snapshot.csv`;
}

export function sheetTypeOf(state: SheetStepState, column: Pick<PreviewColumn, 'name' | 'guess'>): CsvFieldType {
  return state.types[column.name] ?? column.guess;
}

export function afterPreview(state: SheetStepState, preview: TablePreview, link: SheetLinkSummary): SheetStepState {
  if (preview.kind !== 'table') {
    return { ...state, idColumn: undefined };
  }
  const kept = state.idColumn !== undefined && preview.columns.some((column) => column.name === state.idColumn);
  const idColumn = kept ? state.idColumn : (preview.idSuggestion ?? preview.columns[0]?.name);
  const collection = state.collection === '' ? (collectionNameOfLink(link) ?? '') : state.collection;
  return { ...state, idColumn, collection };
}

export function sheetSpecOf(state: SheetStepState, preview: TablePreview | undefined): SheetSourceSpec | undefined {
  if (state.loadedLink === undefined || state.loadedLink !== state.link.trim() || preview?.kind !== 'table' || state.idColumn === undefined) {
    return undefined;
  }
  if (!addressesClean(addressGaps(preview, state.idColumn))) {
    return undefined;
  }
  const collection = collectionNameOf(state.collection);
  if (collection === undefined) {
    return undefined;
  }
  const spec: SheetSourceSpec = {
    collection,
    link: state.loadedLink,
    delimiter: preview.delimiter,
    header: preview.header,
    idColumn: state.idColumn,
    fields: preview.columns.map((column) => ({ column: column.name, type: sheetTypeOf(state, column) })),
    snapshot: state.snapshot,
  };
  assert(
    spec.fields.some((field) => field.column === spec.idColumn),
    'The address column is one of the columns',
  );
  return spec;
}
