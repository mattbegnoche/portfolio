import { assert } from '../../../../../shared/core/assert';
import { parseAstroCollectionName } from '../../../../../shared/properties/astroContent';
import type { CsvFieldType } from '../../../../../shared/properties/cmsSources/csvFields';
import { CSV_SOURCE_LIMITS, type CsvSourceSpec, type PreviewColumn, type TablePreview } from '../../../../../shared/properties/cmsSources/csvSourceContract';
import type { TableDelimiter } from '../../../../../shared/properties/cmsSources/sourceConfig';
import { csvFieldKeys, csvSlugOf } from '../../../../../shared/properties/dataSources/csv/csvFieldKeys';
import type { CsvDelimiterChoice, CsvHeaderMode } from '../../../../../shared/properties/dataSources/csv/csvTypes';

export const NEW_TABLE_FOLDER = 'src/data';

export const NEW_TABLE_COLUMNS: readonly string[] = ['slug', 'title'];

export type CsvStepState =
  | {
      readonly origin: 'existing';
      readonly file: string | undefined;
      readonly delimiter: CsvDelimiterChoice;
      readonly header: CsvHeaderMode;
      readonly idColumn: string | undefined;
      readonly types: Readonly<Record<string, CsvFieldType>>;
      readonly collection: string;
    }
  | {
      readonly origin: 'new';
      readonly name: string;
      readonly columns: readonly string[];
      readonly idColumn: string;
      readonly types: Readonly<Record<string, CsvFieldType>>;
    };

export const START_EXISTING: CsvStepState = {
  origin: 'existing',
  file: undefined,
  delimiter: 'detect',
  header: 'first-row',
  idColumn: undefined,
  types: {},
  collection: '',
};
export const START_NEW: CsvStepState = { origin: 'new', name: '', columns: NEW_TABLE_COLUMNS, idColumn: 'slug', types: {} };

export function collectionNameOf(label: string): string | undefined {
  const base =
    label
      .split('/')
      .pop()
      ?.replace(/\.(csv|tsv)$/i, '') ?? '';
  try {
    return parseAstroCollectionName(base);
  } catch {
    return undefined;
  }
}

export function newTableFile(name: string): string | undefined {
  const slug = csvSlugOf(name);
  return slug === '' ? undefined : `${NEW_TABLE_FOLDER}/${slug}.csv`;
}

export function typeOf(state: CsvStepState, column: Pick<PreviewColumn, 'name' | 'guess'>): CsvFieldType {
  return state.types[column.name] ?? column.guess;
}

export function addressGaps(preview: Extract<TablePreview, { kind: 'table' }>, idColumn: string | undefined): PreviewColumn['address'] | undefined {
  const column = preview.columns.find((each) => each.name === idColumn);
  return column?.address;
}

export function addressesClean(gaps: PreviewColumn['address'] | undefined): boolean {
  if (gaps === undefined) {
    return false;
  }
  return gaps.emptyCount === 0 && gaps.duplicateCount === 0;
}

export function linesText(lines: readonly number[], total: number, formatList: (items: readonly string[]) => string): string {
  const shown = lines.slice(0, 5).map(String);
  assert(shown.length <= total || total === 0, 'A gap lists no more lines than it has');
  return total > shown.length ? formatList([...shown, `+${total - shown.length}`]) : formatList(shown);
}

export function newColumnsProblem(columns: readonly string[]): 'cmsSources.csv.columnNameEmpty' | 'cmsSources.csv.columnNameTaken' | undefined {
  const names = columns.map((name) => name.trim());
  if (names.some((name) => name === '')) {
    return 'cmsSources.csv.columnNameEmpty';
  }
  if (new Set(names).size !== names.length) {
    return 'cmsSources.csv.columnNameTaken';
  }
  return undefined;
}

export function specOf(state: CsvStepState, preview: TablePreview | undefined): CsvSourceSpec | undefined {
  if (state.origin === 'new') {
    return newSpec(state);
  }
  if (state.file === undefined || preview?.kind !== 'table' || state.idColumn === undefined) {
    return undefined;
  }
  if (!addressesClean(addressGaps(preview, state.idColumn))) {
    return undefined;
  }
  const collection = collectionNameOf(state.collection);
  if (collection === undefined) {
    return undefined;
  }
  const delimiter: TableDelimiter = preview.delimiter;
  return {
    collection,
    file: state.file,
    origin: { kind: 'existing' },
    delimiter,
    header: preview.header,
    idColumn: state.idColumn,
    fields: preview.columns.map((column) => ({ column: column.name, type: typeOf(state, column) })),
  };
}

function newSpec(state: Extract<CsvStepState, { origin: 'new' }>): CsvSourceSpec | undefined {
  const collection = collectionNameOf(state.name);
  const file = newTableFile(state.name);
  const columns = state.columns.map((name) => name.trim());
  if (collection === undefined || file === undefined || newColumnsProblem(columns) !== undefined) {
    return undefined;
  }
  if (columns.length === 0 || columns.length > CSV_SOURCE_LIMITS.columnsMax || !columns.includes(state.idColumn)) {
    return undefined;
  }
  if (new Set(csvFieldKeys(columns)).size !== columns.length) {
    return undefined;
  }
  return {
    collection,
    file,
    origin: { kind: 'new' },
    delimiter: 'comma',
    header: 'first-row',
    idColumn: state.idColumn,
    fields: columns.map((column) => ({ column, type: state.types[column] ?? 'text' })),
  };
}

export function idColumnAfterPreview(chosen: string | undefined, preview: TablePreview): string | undefined {
  if (preview.kind !== 'table') {
    return undefined;
  }
  if (chosen !== undefined && preview.columns.some((column) => column.name === chosen)) {
    return chosen;
  }
  return preview.idSuggestion ?? preview.columns[0]?.name;
}
