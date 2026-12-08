import fs from 'node:fs';

import { assert } from '../../../shared/core/assert';
import { toRecord } from '../../../shared/core/record';
import { err, ok, type Result } from '../../../shared/core/result';
import { cellValue, csvFieldTypeOfPattern } from '../../../shared/properties/cmsSources/csvFields';
import { parseSourceConfig, type SourceConfig } from '../../../shared/properties/cmsSources/sourceConfig';
import { decodeCsvBytes } from '../../../shared/properties/dataSources/csv/csvDecode';
import { csvEntries } from '../../../shared/properties/dataSources/csv/csvEntries';
import { csvFieldKeys } from '../../../shared/properties/dataSources/csv/csvFieldKeys';
import { CSV_LIMITS } from '../../../shared/properties/dataSources/csv/csvLimits';
import { parseCsv } from '../../../shared/properties/dataSources/csv/csvParse';
import { csvProblem } from '../../../shared/properties/dataSources/csv/csvProblems';
import type { CsvProblem, ParsedTable } from '../../../shared/properties/dataSources/csv/csvTypes';
import { cmsSourcePath } from '../../lib/contentPaths';

export type CsvSourceOptions = Extract<SourceConfig, { readonly kind: 'csv-file' }>;

interface LoaderFacts {
  readonly kind?: string;
  readonly file?: string;
}

export function csvSourceOptions(loader: unknown): CsvSourceOptions | undefined {
  const value = toRecord(loader);
  if (value === undefined || value['kind'] !== 'file' || value['parser'] !== true) {
    return undefined;
  }
  const config = parseSourceConfig(value['parserSource'] ?? value['source']);
  return config.ok && config.value.kind === 'csv-file' ? config.value : undefined;
}

export function loaderFile(loader: LoaderFacts | undefined): string {
  const file = typeof loader?.file === 'string' ? loader.file : '';
  return file.replace(/\\/g, '/').replace(/^\.\//, '');
}

export interface ReadTable {
  readonly text: string;
  readonly table: ParsedTable;
  readonly keys: readonly string[];
}

export function readCsvSource(projectPath: string, file: string, options: Pick<CsvSourceOptions, 'delimiter' | 'header'>): Result<ReadTable, CsvProblem> {
  const absolute = cmsSourcePath(projectPath, file);
  let bytes: Buffer;
  try {
    if (fs.statSync(absolute).size > CSV_LIMITS.bytesMax) {
      return err(csvProblem('bytes-over-limit', undefined));
    }
    bytes = fs.readFileSync(absolute);
  } catch {
    return err(csvProblem('edit-row-missing', undefined));
  }
  const text = decodeCsvBytes(bytes);
  if (!text.ok) {
    return text;
  }
  const parsed = parseCsv(text.value, { delimiter: options.delimiter, header: options.header });
  if (!parsed.ok) {
    return parsed;
  }
  const keys = csvFieldKeys(parsed.value.columns.map((column) => column.name));
  assert(keys.length === parsed.value.columns.length, 'Every column has a field key');
  return ok({ text: text.value, table: parsed.value, keys });
}

export type CellKind = 'number' | 'boolean' | 'text';

export function cellKinds(schema: unknown, keys: readonly string[]): ReadonlyMap<string, CellKind> {
  const properties = toRecord(toRecord(schema)?.['properties']) ?? {};
  const kinds = new Map<string, CellKind>();
  for (const key of keys) {
    const node = toRecord(properties[key]);
    const type = csvFieldTypeOfPattern(node?.['pattern']);
    kinds.set(key, type === 'number' ? 'number' : type === 'boolean' ? 'boolean' : 'text');
  }
  assert(kinds.size <= keys.length, 'One kind per field');
  return kinds;
}

export interface CsvSourceEntry {
  readonly id: string;
  readonly row: number;
  readonly data: Readonly<Record<string, unknown>>;
}

export function csvSourceEntries(
  read: ReadTable,
  options: Pick<CsvSourceOptions, 'idColumn'>,
  kinds: ReadonlyMap<string, CellKind>,
): Result<readonly CsvSourceEntry[], CsvProblem> {
  const entries = csvEntries(read.table, options.idColumn);
  if (!entries.ok) {
    return entries;
  }
  const listed = entries.value.map((entry, row) => {
    const data: Record<string, unknown> = {};
    for (const [key, text] of Object.entries(entry.data)) {
      data[key] = cellValue(text, kinds.get(key) ?? 'text');
    }
    return { id: entry.id, row, data };
  });
  assert(listed.length === read.table.rows.length, 'One entry per row');
  return ok(listed);
}
