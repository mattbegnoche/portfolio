
import { assert } from '../../../core/assert';
import { CSV_LIMITS } from './csvLimits';

export const CSV_COLUMN_TYPES = ['number', 'boolean', 'date', 'image', 'link', 'long-text', 'text', 'empty'] as const;
export type CsvColumnType = (typeof CSV_COLUMN_TYPES)[number];

export interface CsvColumnGuess {
  readonly type: CsvColumnType;
  readonly optional: boolean;
}

export const CSV_COLUMN_FIELDS = {
  number: { field: 'number', schema: 'csvNumber' },
  boolean: { field: 'switch', schema: 'csvBoolean' },
  date: { field: 'date', schema: 'z.coerce.date()' },
  image: { field: 'image', schema: 'z.string().url()' },
  link: { field: 'link', schema: 'z.string().url()' },
  'long-text': { field: 'long-text', schema: 'z.string()' },
  text: { field: 'text', schema: 'z.string()' },
  empty: { field: 'text', schema: 'z.string()' },
} as const satisfies Record<CsvColumnType, { readonly field: string; readonly schema: string }>;

const PLAIN_DECIMAL = /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;
const IMAGE_PATH = /\.(?:avif|gif|jpe?g|png|svg|webp)$/i;

export function guessCsvColumnType(values: readonly string[]): CsvColumnGuess {
  const optional = values.some((value) => value.trim() === '');
  const sample: string[] = [];
  for (const value of values) {
    if (sample.length >= CSV_LIMITS.typeSampleValuesMax) {
      break;
    }
    if (value.trim() !== '') {
      sample.push(value);
    }
  }
  assert(sample.length <= CSV_LIMITS.typeSampleValuesMax, 'guessCsvColumnType: the sample is bounded');
  return { type: typeOfSample(sample), optional };
}

function typeOfSample(sample: readonly string[]): CsvColumnType {
  if (sample.length === 0) {
    return 'empty';
  }
  if (sample.every((value) => csvNumberValue(value) !== undefined)) {
    return 'number';
  }
  if (sample.every((value) => csvBooleanValue(value) !== undefined)) {
    return 'boolean';
  }
  if (sample.every(isIsoDate)) {
    return 'date';
  }
  if (sample.every(isWebLink)) {
    return sample.every((value) => IMAGE_PATH.test(new URL(value).pathname)) ? 'image' : 'link';
  }
  const characters = sample.reduce((total, value) => total + value.length, 0);
  return Math.floor(characters / sample.length) > CSV_LIMITS.longTextCharsMin ? 'long-text' : 'text';
}

export function csvNumberValue(value: string): number | undefined {
  if (!PLAIN_DECIMAL.test(value)) {
    return undefined;
  }
  const number = Number(value);
  return String(number) === value ? number : undefined;
}

export function csvBooleanValue(value: string): boolean | undefined {
  const word = value.toLowerCase();
  if (word === 'true' || word === 'yes' || word === '1') {
    return true;
  }
  if (word === 'false' || word === 'no' || word === '0') {
    return false;
  }
  return undefined;
}

function isIsoDate(value: string): boolean {
  const match = ISO_DATE.exec(value);
  if (match === null) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function isWebLink(value: string): boolean {
  if (!/^https?:\/\//i.test(value)) {
    return false;
  }
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}
