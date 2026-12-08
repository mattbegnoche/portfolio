import fs from 'node:fs';

import { assert } from '../../../shared/core/assert';
import { astroArrayIds } from '../../../shared/properties/cmsSources/astroEntryIds';

export const BUILD_CHECK_LIMITS = {
  rowsMax: 5_000,
  detailCharsMax: 300,
  fileBytesMax: 8 * 1024 * 1024,
  cacheEntriesMax: 64,
} as const satisfies Record<string, number>;

export interface BuildRow {
  readonly id: string;
  readonly data: Readonly<Record<string, unknown>>;
}

export type BuildCheck =
  | { readonly kind: 'rows'; readonly rows: readonly BuildRow[]; readonly skipped: number }
  | { readonly kind: 'threw'; readonly detail: string }
  | { readonly kind: 'unchecked' };

export type ParserRunner = (collection: string, text: string) => Promise<unknown>;

export function parseBuildAnswer(input: unknown): BuildCheck {
  const value = plain(input);
  if (value === undefined) {
    return { kind: 'unchecked' };
  }
  const threw = value['threw'];
  if (typeof threw === 'string') {
    return { kind: 'threw', detail: threw.slice(0, BUILD_CHECK_LIMITS.detailCharsMax) };
  }
  if (value['tooMany'] === true) {
    return { kind: 'threw', detail: `More than ${BUILD_CHECK_LIMITS.rowsMax} rows.` };
  }
  const shape = value['shape'];
  const data = value['data'];
  if (shape === 'array' && Array.isArray(data)) {
    return arrayRows(data);
  }
  const keyed = plain(data);
  if (shape === 'keyed' && keyed !== undefined) {
    return keyedRows(keyed);
  }
  return { kind: 'unchecked' };
}

function arrayRows(data: readonly unknown[]): BuildCheck {
  if (data.length > BUILD_CHECK_LIMITS.rowsMax) {
    return { kind: 'threw', detail: `More than ${BUILD_CHECK_LIMITS.rowsMax} rows.` };
  }
  const ids = astroArrayIds(data);
  const rows = ids.kept.map(({ index, id }) => ({ id, data: plain(data[index]) ?? {} }));
  assert(rows.length <= BUILD_CHECK_LIMITS.rowsMax, 'Build rows stay bounded');
  return { kind: 'rows', rows, skipped: ids.skipped.length + ids.replaced.length };
}

function keyedRows(data: Readonly<Record<string, unknown>>): BuildCheck {
  const entries = Object.entries(data).filter(([key, item]) => !(key === '$schema' && typeof item === 'string'));
  if (entries.length > BUILD_CHECK_LIMITS.rowsMax) {
    return { kind: 'threw', detail: `More than ${BUILD_CHECK_LIMITS.rowsMax} rows.` };
  }
  const rows = entries.map(([id, item]) => ({ id, data: plain(item) ?? {} }));
  return { kind: 'rows', rows, skipped: 0 };
}

function plain(input: unknown): Readonly<Record<string, unknown>> | undefined {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return undefined;
  }
  return Object.fromEntries(Object.entries(input));
}

const cache = new Map<string, BuildCheck>();

export async function checkBuild(
  run: ParserRunner,
  target: { readonly collection: string; readonly projectPath: string; readonly absolute: string },
): Promise<BuildCheck> {
  let stat: fs.Stats;
  try {
    stat = fs.statSync(target.absolute);
  } catch {
    return { kind: 'unchecked' };
  }
  if (stat.size > BUILD_CHECK_LIMITS.fileBytesMax) {
    return { kind: 'unchecked' };
  }
  const key = `${target.projectPath}\u0000${target.collection}\u0000${target.absolute}\u0000${stat.size}\u0000${stat.mtimeMs}`;
  const known = cache.get(key);
  if (known !== undefined) {
    return known;
  }
  let answer: BuildCheck;
  try {
    answer = parseBuildAnswer(await run(target.collection, fs.readFileSync(target.absolute, 'utf8')));
  } catch {
    return { kind: 'unchecked' };
  }
  if (cache.size >= BUILD_CHECK_LIMITS.cacheEntriesMax) {
    cache.clear();
  }
  cache.set(key, answer);
  assert(cache.size <= BUILD_CHECK_LIMITS.cacheEntriesMax, 'The build check cache is bounded');
  return answer;
}
