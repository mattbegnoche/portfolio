import { assert } from '../../core/assert';
import { csvBooleanValue, csvNumberValue, type CsvColumnType } from '../dataSources/csv/csvColumnTypes';

export const CSV_FIELD_TYPES = ['text', 'long-text', 'number', 'boolean', 'date', 'link', 'image'] as const;
export type CsvFieldType = (typeof CSV_FIELD_TYPES)[number];

export type CsvSchemaHelper = 'csvNumber' | 'csvBoolean' | 'csvImage';

export const CSV_FIELD_SCHEMA = {
  text: { code: 'z.string()', helper: undefined },
  'long-text': { code: 'z.string()', helper: undefined },
  number: { code: 'csvNumber', helper: 'csvNumber' },
  boolean: { code: 'csvBoolean', helper: 'csvBoolean' },
  date: { code: 'z.coerce.date()', helper: undefined },
  link: { code: 'z.string().url()', helper: undefined },
  image: { code: 'csvImage', helper: 'csvImage' },
} as const satisfies Record<CsvFieldType, { readonly code: string; readonly helper: CsvSchemaHelper | undefined }>;

export const CSV_SCHEMA_PATTERNS = {
  number: String.raw`^-?(?:0|[1-9]\d*)(?:\.\d+)?$`,
  boolean: String.raw`^(?:true|false|yes|no|1|0)$`,
  image: String.raw`^\S+\.(?:avif|gif|jpe?g|png|svg|webp)(?:[?#]\S*)?$`,
} as const satisfies Record<'number' | 'boolean' | 'image', string>;

export function isCsvFieldType(input: unknown): input is CsvFieldType {
  return typeof input === 'string' && CSV_FIELD_TYPES.some((type) => type === input);
}

export function fieldTypeOfGuess(guess: CsvColumnType): CsvFieldType {
  switch (guess) {
    case 'number':
      return 'number';
    case 'boolean':
      return 'boolean';
    case 'date':
      return 'date';
    case 'image':
      return 'image';
    case 'link':
      return 'link';
    case 'long-text':
      return 'long-text';
    case 'text':
    case 'empty':
      return 'text';
    default: {
      const exhaustive: never = guess;
      return exhaustive;
    }
  }
}

export function csvFieldTypeOfPattern(pattern: unknown): CsvFieldType | undefined {
  if (pattern === CSV_SCHEMA_PATTERNS.number) {
    return 'number';
  }
  if (pattern === CSV_SCHEMA_PATTERNS.boolean) {
    return 'boolean';
  }
  return pattern === CSV_SCHEMA_PATTERNS.image ? 'image' : undefined;
}

export function cellValue(text: string, kind: 'number' | 'boolean' | 'text'): string | number | boolean | undefined {
  if (text === '') {
    return undefined;
  }
  if (kind === 'number') {
    return csvNumberValue(text) ?? text;
  }
  if (kind === 'boolean') {
    return csvBooleanValue(text) ?? text;
  }
  return text;
}

export function cellText(value: unknown, previous: string): string {
  if (value === undefined || value === null) {
    return '';
  }
  if (typeof value === 'boolean') {
    return booleanWord({ value, previous });
  }
  if (typeof value === 'number') {
    assert(Number.isFinite(value), 'A cell number is finite');
    return String(value);
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof value === 'string') {
    return value;
  }
  throw new Error('This value does not fit in a spreadsheet cell.');
}

const BOOLEAN_WORDS = [
  ['true', 'false'],
  ['yes', 'no'],
  ['1', '0'],
] as const;

function booleanWord({ value, previous }: { readonly value: boolean; readonly previous: string }): string {
  const lower = previous.toLowerCase();
  const pair = BOOLEAN_WORDS.find((words) => words[0] === lower || words[1] === lower) ?? BOOLEAN_WORDS[0];
  const word = value ? pair[0] : pair[1];
  if (previous !== '' && previous === previous.toUpperCase() && previous !== previous.toLowerCase()) {
    return word.toUpperCase();
  }
  if (previous.length > 1 && previous.charAt(0) === previous.charAt(0).toUpperCase() && previous.slice(1) === previous.slice(1).toLowerCase()) {
    return word.charAt(0).toUpperCase() + word.slice(1);
  }
  return word;
}
