
import { assert } from '../../../core/assert';
import { CSV_LIMITS } from './csvLimits';
import type { CsvColumn } from './csvTypes';

const placeName = (index: number): string => `Column ${index + 1}`;

export function namedColumns(headers: readonly string[]): readonly CsvColumn[] {
  assert(headers.length <= CSV_LIMITS.columnsMax, 'namedColumns: the tokenizer bounds the header');
  const written = new Set(headers.map((header) => header.trim()).filter((name) => name !== ''));
  const taken = new Set<string>();
  const columns = headers.map((header, index): CsvColumn => {
    const trimmed = header.trim();
    const wanted = trimmed === '' ? placeName(index) : trimmed;
    const name = freeName(wanted, { taken, written, own: trimmed === wanted });
    taken.add(name);
    return { name, header };
  });
  assert(taken.size === columns.length, 'namedColumns: every name is unique');
  return columns;
}

export function placeColumns(count: number): readonly CsvColumn[] {
  assert(Number.isSafeInteger(count), 'placeColumns: a count is an integer');
  assert(count <= CSV_LIMITS.columnsMax, 'placeColumns: the tokenizer bounds the column count');
  return Array.from({ length: count }, (_, index) => ({ name: placeName(index), header: undefined }));
}

function freeName(wanted: string, context: { readonly taken: ReadonlySet<string>; readonly written: ReadonlySet<string>; readonly own: boolean }): string {
  const blocked = (name: string): boolean => {
    if (context.taken.has(name)) {
      return true;
    }
    return !context.own && context.written.has(name);
  };
  if (!blocked(wanted)) {
    return wanted;
  }
  const suffixMax = CSV_LIMITS.columnsMax * 2 + 2;
  for (let suffix = 2; suffix <= suffixMax; suffix += 1) {
    const name = `${wanted} ${suffix}`;
    if (!context.taken.has(name) && !context.written.has(name)) {
      return name;
    }
  }
  assert(false, 'freeName: a free suffix exists within the bound');
}
