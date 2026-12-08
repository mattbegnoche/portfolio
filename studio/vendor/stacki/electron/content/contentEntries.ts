import { cmsDirectoryPath, cmsSourcePath } from '../lib/contentPaths';
import fs from 'fs';
import path from 'path';

import { LIMITS } from '../../shared/core/limits';
import type { MessageRef } from '../../shared/core/i18n/messageReference';
import { described, type Described } from '../../shared/properties/i18n/messageRef';
import { toRecord, toArray } from '../../shared/core/record';
import { MAIN_LIMITS } from '../lib/mainLimits';
import { runSliced, runSync, type SlicedWork } from '../lib/slicedWork';
import { writeProjectText } from '../../../../src/features/cms/cmsHost';
import { assertContentWitness } from './contentWitness';
import { entryTitleOf, titleFieldsOf } from '../../shared/properties/entryTitle';
import * as frontmatter from './formats/markdownEntry';
import * as jsonFormat from './formats/json';
import * as yamlFormat from './formats/yaml';
import * as tomlFormat from './formats/toml';
import * as csvFormat from './formats/csv';
import * as tsvFormat from './formats/tsv';
import * as ndjsonFormat from './formats/ndjson';
import type { BuildCheck } from './sources/buildCheck';
import { astroArrayIds } from '../../shared/properties/cmsSources/astroEntryIds';
import { cellKinds, csvSourceEntries, csvSourceOptions, readCsvSource, type CsvSourceOptions } from './sources/csvTable';
import { feedSourceListing } from './sources/feed/feedEntries';
import { restListing } from './sources/rest/restRecognition';
import { sheetSourceListing } from './sources/sheet/sheetListing';


interface FormatEdit {
  readonly path: readonly (string | number)[];
  readonly value?: unknown;
  readonly rename?: string;
}

interface FormatModule {
  readonly parseData: (text: string) => unknown;
  readonly applyEdits: (text: string, edits: readonly FormatEdit[], opts?: { readonly body?: string }) => string;
  readonly DELETE: symbol;
}

const FORMATS: Record<string, FormatModule> = {
  md: frontmatter,
  mdx: frontmatter,
  mdoc: frontmatter,
  markdown: frontmatter,
  json: jsonFormat,
  yaml: yamlFormat,
  yml: yamlFormat,
  toml: tomlFormat,
  csv: csvFormat,
  tsv: tsvFormat,
  ndjson: ndjsonFormat,
};

const extensionOf = (file: string): string => (file.split('.').pop() || '').toLowerCase();
const formatFor = (file: string): FormatModule | undefined => FORMATS[extensionOf(file)];
const formatName = (file: string): string => {
  const ext = extensionOf(file);
  return FORMATS[ext] === frontmatter ? 'frontmatter' : ext;
};

const toPosix = (filePath: string): string => filePath.split(path.sep).join('/');
const isPlainObject = (value: unknown): boolean => !!value && typeof value === 'object' && !Array.isArray(value);

function globToRegExp(pattern: string): RegExp {
  let out = '';
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern.charAt(i);
    if (ch === '*') {
      if (pattern.charAt(i + 1) === '*') {
        out += pattern.charAt(i + 2) === '/' ? '(?:.*\\/)?' : '.*';
        i += pattern.charAt(i + 2) === '/' ? 2 : 1;
      } else {
        out += '[^/]*';
      }
    } else if (ch === '[' && pattern.indexOf(']', i + 2) !== -1) {
      const close = pattern.indexOf(']', i + 2);
      out += characterClass(pattern.slice(i + 1, close));
      i = close;
    } else if (ch === '{') {
      const close = pattern.indexOf('}', i);
      out += `(?:${pattern
        .slice(i + 1, close)
        .split(',')
        .map((choice) => choice.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
        .join('|')})`;
      i = close;
    } else if (ch === '?') {
      out += '[^/]';
    } else {
      out += ch.replace(/[.+^${}()|[\]\\]/g, '\\$&');
    }
  }
  return new RegExp(`^${out}$`);
}

function characterClass(body: string): string {
  const negated = body.startsWith('!') || body.startsWith('^');
  const members = (negated ? body.slice(1) : body).replace(/[\\[\]^]/g, '\\$&');
  return negated ? `[^/${members}]` : `(?!/)[${members}]`;
}

function globMatcher(pattern: LoaderInfo['pattern']): (relative: string) => boolean {
  const list: readonly string[] = typeof pattern === 'string' ? [pattern] : (pattern ?? []);
  const wanted = list.filter((each) => !each.startsWith('!')).map(globToRegExp);
  const excluded = list.filter((each) => each.startsWith('!')).map((each) => globToRegExp(each.slice(1)));
  return (relative) => wanted.some((matcher) => matcher.test(relative)) && !excluded.some((matcher) => matcher.test(relative));
}

function* walkFilesSliced(directory: string, base = directory, out: string[] = [], depth = 0): SlicedWork<string[]> {
  if (depth > MAIN_LIMITS.directoryDepthMax) {
    return out;
  }
  let entries: fs.Dirent[] = [];
  try {
    entries = fs.readdirSync(directory, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') {
      continue;
    }
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      yield* walkFilesSliced(full, base, out, depth + 1);
    } else {
      out.push(toPosix(path.relative(base, full)));
    }
  }
  yield;
  return out;
}

export interface LoaderInfo {
  readonly kind?: string;
  readonly base?: string;
  readonly pattern?: string | readonly string[];
  readonly file?: string;
  readonly generateId?: unknown;
  readonly parser?: unknown;
}

export interface ContentCollection {
  readonly name: string;
  readonly loader?: LoaderInfo;
  readonly editable?: boolean;
  readonly schema?: unknown;
  readonly build?: BuildCheck;
}

export interface Entry {
  readonly id: string;
  readonly file: string;
  readonly format: string;
  readonly locator: readonly (string | number)[];
  readonly data: unknown;
  readonly title: string;
  readonly body?: string;
  readonly hasBody?: boolean;
  readonly error?: string;
  readonly keyed?: boolean;
}

export interface EntryEdit {
  readonly path: readonly (string | number)[];
  readonly value?: unknown;
  readonly rename?: string;
}

export interface ListResult {
  readonly entries: Entry[];
  readonly readOnly: boolean;
  readonly reason?: string | undefined;
  readonly reasonRef?: MessageRef | undefined;
  readonly idsAreGuesses?: boolean;
  readonly idNote?: string | undefined;
  readonly idNoteRef?: MessageRef | undefined;
  readonly shape?: string;
  readonly parsed?: boolean;
  readonly parserNote?: string | undefined;
  readonly parserNoteRef?: MessageRef | undefined;
  readonly skippedRows?: number;
  readonly buildCheck?: 'matches' | 'differs' | 'threw';
  readonly failure?: string;
}

function idNoteFields(problem: Described): Pick<ListResult, 'idNote' | 'idNoteRef'> {
  return { idNote: problem.message, ...(problem.messageRef === undefined ? {} : { idNoteRef: problem.messageRef }) };
}

function parserNoteFields(problem: Described): Pick<ListResult, 'parserNote' | 'parserNoteRef'> {
  return { parserNote: problem.message, ...(problem.messageRef === undefined ? {} : { parserNoteRef: problem.messageRef }) };
}

function listEntries(projectPath: string, collection: ContentCollection): ListResult {
  return runSync(entriesSliced(projectPath, collection));
}

function listEntriesSliced(projectPath: string, collection: ContentCollection): Promise<ListResult> {
  return runSliced(entriesSliced(projectPath, collection));
}

function* entriesSliced(projectPath: string, collection: ContentCollection): SlicedWork<ListResult> {
  const loader = collection.loader ?? {};
  if (loader.kind === 'glob') {
    return yield* globEntries(projectPath, collection);
  }
  if (loader.kind === 'file') {
    return fileEntries(projectPath, collection);
  }
  if (loader.kind === 'custom') {
    const sheet = sheetSourceListing(projectPath, collection);
    if (sheet !== undefined) {
      return sheet;
    }
    const titleFields = titleFieldsOf(collection.schema);
    const rest = restListing(projectPath, collection, (data, id) => entryTitleOf(data, { id, fields: titleFields }));
    if (rest !== undefined) {
      return rest;
    }
    const feed = feedSourceListing(projectPath, collection);
    if (feed !== undefined) {
      return feed;
    }
  }
  return { entries: [], readOnly: true, ...readOnlyReason(collection) };
}

function readOnlyReason(collection: ContentCollection): ReasonFields {
  const loader = collection.loader ?? {};
  if (loader.kind === 'custom') {
    return reasonFields(described('cmsBackend.entries.customLoader', { collection: collection.name }));
  }
  return {};
}

type ReasonFields = { readonly reason?: string; readonly reasonRef?: MessageRef };
function reasonFields(problem: Described): ReasonFields {
  return { reason: problem.message, ...(problem.messageRef === undefined ? {} : { reasonRef: problem.messageRef }) };
}

function* globEntries(projectPath: string, collection: ContentCollection): SlicedWork<ListResult> {
  const loader = collection.loader ?? {};
  const root = cmsDirectoryPath(projectPath, String(loader.base ?? ''));
  const files = (yield* walkFilesSliced(root)).filter(globMatcher(loader.pattern));
  files.sort();

  const titleFields = titleFieldsOf(collection.schema);
  const entries: Entry[] = [];
  for (const rel of files) {
    const abs = path.join(root, rel);
    const format = formatFor(rel);
    if (!format) {
      continue;
    }
    let text = '';
    try {
      text = fs.readFileSync(abs, 'utf8');
    } catch {
      continue;
    }
    const base: Pick<Entry, 'id' | 'file' | 'format' | 'locator'> = {
      id: rel.replace(/\.[^./]+$/, ''),
      file: toPosix(path.relative(projectPath, abs)),
      format: formatName(rel),
      locator: [],
    };
    let entry: Omit<Entry, 'title'>;
    try {
      if (format === frontmatter) {
        const parsed = frontmatter.parse(text);
        entry = { ...base, data: parsed.data || {}, body: parsed.body, hasBody: true };
      } else {
        entry = { ...base, data: format.parseData(text) };
      }
    } catch (error: unknown) {
      entry = { ...base, error: String(error instanceof Error ? error.message : error), data: {} };
    }
    entries.push({ ...entry, title: entryTitleOf(entry.data, { id: entry.id, fields: titleFields }) });
    yield;
  }

  const generated = loader.generateId;
  return {
    entries,
    readOnly: false,
    idsAreGuesses: !!generated,
    ...(generated ? idNoteFields(described('cmsBackend.entries.idsGenerated', { collection: collection.name })) : {}),
  };
}

interface RawRecord {
  readonly id: string;
  readonly idKey: string | undefined;
  readonly keyed?: boolean;
  readonly locator: readonly (string | number)[];
  readonly record: Record<string, unknown>;
}

function locateRecords(data: unknown): { shape: string; records: RawRecord[]; skipped: number } {
  const list = toArray(data);
  if (list) {
    const ids = astroArrayIds(list);
    return {
      shape: 'array',
      skipped: ids.skipped.length + ids.replaced.length,
      records: ids.kept.map(({ index, id }) => {
        const rec = toRecord(list[index]) ?? {};
        return { id, idKey: rec['id'] === undefined || rec['id'] === null ? 'slug' : 'id', locator: [index], record: rec };
      }),
    };
  }
  const top = toRecord(data);
  if (!top) {
    return { shape: 'unknown', records: [], skipped: 0 };
  }

  const keys = Object.keys(top).filter((key) => key !== '$schema');
  if (keys.length && keys.every((key) => isPlainObject(top[key]))) {
    return {
      shape: 'keyed',
      skipped: 0,
      records: keys.map((key) => ({
        id: key,
        idKey: undefined,
        keyed: true,
        locator: [key],
        record: toRecord(top[key]) ?? {},
      })),
    };
  }

  const records: RawRecord[] = [];
  const visit = (node: unknown, locator: readonly (string | number)[]): void => {
    const depth = locator.length;
    if (depth > LIMITS.ipcDepthMax) {
      return;
    }
    const items = toArray(node);
    if (items) {
      items.forEach((item, index) => visit(item, [...locator, index]));
      return;
    }
    const record = toRecord(node);
    if (!record) {
      return;
    }
    const id = record['id'];
    if (typeof id === 'string' && locator.length) {
      records.push({ id, idKey: 'id', locator, record });
      return;
    }
    for (const [key, value] of Object.entries(record)) {
      visit(value, [...locator, key]);
    }
  };
  visit(data, []);
  return { shape: records.length ? 'nested' : 'single', records, skipped: 0 };
}

const errorMessage = (error: unknown): string => (error instanceof Error ? error.message : String(error));

function fileEntries(projectPath: string, collection: ContentCollection): ListResult {
  const loader = collection.loader ?? {};
  const rel = toPosix(String(loader.file ?? '')).replace(/^\.\//, '');
  const build = collection.build;
  if (build?.kind === 'threw') {
    return {
      entries: [],
      readOnly: true,
      buildCheck: 'threw',
      failure: build.detail,
      ...reasonFields(described('cmsSources.backend.parserFailed', { collection: collection.name, detail: build.detail })),
    };
  }
  const csv = csvSourceOptions(collection.loader);
  const own = csv === undefined ? ownFileEntries(projectPath, collection, rel) : csvSourceListing(projectPath, collection, { rel, options: csv });
  if (build?.kind !== 'rows') {
    return own;
  }
  if (sameRows(own.entries, build.rows)) {
    return { ...own, buildCheck: 'matches', skippedRows: build.skipped };
  }
  const titleFields = titleFieldsOf(collection.schema);
  const entries: Entry[] = build.rows.map((row) => ({
    id: row.id,
    file: rel,
    format: formatName(rel),
    locator: [],
    data: row.data,
    title: entryTitleOf(row.data, { id: row.id, fields: titleFields }),
  }));
  return {
    entries,
    readOnly: true,
    buildCheck: 'differs',
    skippedRows: build.skipped,
    shape: own.shape ?? 'array',
    parsed: true,
    ...reasonFields(described('cmsSources.backend.readOnly', { collection: collection.name })),
  };
}

function sameRows(entries: readonly Entry[], rows: readonly { readonly id: string }[]): boolean {
  if (entries.length !== rows.length) {
    return false;
  }
  return entries.every((entry, index) => entry.id === rows[index]?.id);
}

function csvSourceListing(
  projectPath: string,
  collection: ContentCollection,
  source: { readonly rel: string; readonly options: CsvSourceOptions },
): ListResult {
  const read = readCsvSource(projectPath, source.rel, source.options);
  if (!read.ok) {
    return { entries: [], readOnly: true, ...reasonFields(described('cmsBackend.data.parseFailed', { file: source.rel, detail: read.error.message })) };
  }
  const entries = csvSourceEntries(read.value, source.options, cellKinds(collection.schema, read.value.keys));
  if (!entries.ok) {
    return { entries: [], readOnly: true, ...reasonFields(described('cmsBackend.data.parseFailed', { file: source.rel, detail: entries.error.message })) };
  }
  const titleFields = titleFieldsOf(collection.schema);
  return {
    entries: entries.value.map((entry) => ({
      id: entry.id,
      file: source.rel,
      format: formatName(source.rel),
      locator: [entry.row],
      data: entry.data,
      title: entryTitleOf(entry.data, { id: entry.id, fields: titleFields }),
    })),
    readOnly: false,
    shape: 'array',
    skippedRows: 0,
  };
}

function ownFileEntries(projectPath: string, collection: ContentCollection, rel: string): ListResult {
  const loader = collection.loader ?? {};
  const abs = cmsSourcePath(projectPath, rel);
  const format = formatFor(rel);
  if (!format) {
    return {
      entries: [],
      readOnly: true,
      ...reasonFields(described('cmsBackend.data.unreadableFormat', { extension: path.extname(rel) })),
    };
  }
  let text = '';
  try {
    text = fs.readFileSync(abs, 'utf8');
  } catch (error: unknown) {
    return {
      entries: [],
      readOnly: true,
      ...reasonFields(described('cmsBackend.data.readFailed', { file: rel, detail: errorMessage(error) })),
    };
  }

  let data: unknown;
  try {
    data = format.parseData(text);
  } catch (error: unknown) {
    return {
      entries: [],
      readOnly: true,
      ...reasonFields(described('cmsBackend.data.parseFailed', { file: rel, detail: errorMessage(error) })),
    };
  }

  const { shape, records, skipped } = locateRecords(data);
  const titleFields = titleFieldsOf(collection.schema);
  const entries: Entry[] = records.map(({ id, locator, record, keyed }) => ({
    id,
    file: rel,
    format: formatName(rel),
    locator,
    keyed: !!keyed,
    data: record,
    title: entryTitleOf(record, { id, fields: titleFields }),
  }));

  return {
    entries,
    readOnly: false,
    shape,
    skippedRows: skipped,
    parsed: !!loader.parser,
    ...(loader.parser ? parserNoteFields(described('cmsBackend.entries.parserNote', { collection: collection.name })) : {}),
  };
}

function writeEntry(
  projectPath: string,
  entry: { readonly file: string; readonly locator?: readonly (string | number)[] },
  edits: readonly EntryEdit[],
  {
    body,
    expected,
  }: {
    readonly body?: string;
    readonly expected?: { readonly data?: unknown; readonly body?: string | undefined };
  } = {},
): { ok: true; changed: boolean } {
  const abs = cmsSourcePath(projectPath, entry.file);
  const format = formatFor(entry.file);
  if (!format) {
    throw new Error(`Stacki cannot write ${path.extname(entry.file)} files.`);
  }
  const text = fs.readFileSync(abs, 'utf8');

  const locator = entry.locator ?? [];
  if (expected) {
    assertContentWitness(format.parseData(text), locator, expected.data);
    if (expected.body !== undefined && frontmatter.parse(text).body !== expected.body) {
      throw new Error('Content changed. Reopen the text before saving.');
    }
  }
  const prefixed: FormatEdit[] = edits.map((edit) =>
    edit.rename !== undefined
      ? { path: [...locator, ...edit.path], rename: edit.rename }
      : {
          path: [...locator, ...edit.path],
          value: edit.value === undefined ? format.DELETE : edit.value,
        },
  );

  const next = format === frontmatter ? frontmatter.applyEdits(text, prefixed, { body }) : format.applyEdits(text, prefixed);
  if (next === text) {
    return { ok: true, changed: false };
  }
  writeProjectText(abs, next, text);
  return { ok: true, changed: true };
}

function countEntries(projectPath: string, collection: ContentCollection): number {
  return runSync(countEntriesWork(projectPath, collection));
}

function countEntriesSliced(projectPath: string, collection: ContentCollection): Promise<number> {
  return runSliced(countEntriesWork(projectPath, collection));
}

function* countEntriesWork(projectPath: string, collection: ContentCollection): SlicedWork<number> {
  const loader = collection.loader ?? {};
  if (loader.kind === 'glob') {
    const root = cmsDirectoryPath(projectPath, String(loader.base ?? ''));
    return (yield* walkFilesSliced(root)).filter(globMatcher(loader.pattern)).length;
  }
  if (loader.kind === 'file') {
    try {
      return (yield* entriesSliced(projectPath, collection)).entries.length;
    } catch {
      return 0;
    }
  }
  return 0;
}

function coveredPaths(
  projectPath: string,
  collections: readonly ContentCollection[],
): {
  files: string[];
  dirs: string[];
} {
  return runSync(coveredSliced(projectPath, collections));
}

function coveredPathsSliced(projectPath: string, collections: readonly ContentCollection[]): Promise<CoveredPaths> {
  return runSliced(coveredSliced(projectPath, collections));
}

interface CoveredPaths {
  files: string[];
  dirs: string[];
}

function* coveredSliced(projectPath: string, collections: readonly ContentCollection[]): SlicedWork<CoveredPaths> {
  const files: string[] = [];
  const directories: string[] = [];
  for (const collection of collections) {
    const loader = collection.loader ?? {};
    if (loader.kind === 'file' && loader.file) {
      files.push(toPosix(loader.file).replace(/^\.\//, ''));
    }
    if (loader.kind === 'glob' && loader.base) {
      const base = toPosix(loader.base).replace(/^\.\//, '').replace(/\/$/, '');
      if (isDataDirectory(base)) {
        const root = cmsDirectoryPath(projectPath, base);
        const matches = globMatcher(loader.pattern);
        for (const relative of yield* walkFilesSliced(root)) {
          if (matches(relative)) {
            files.push(toPosix(path.relative(projectPath, path.join(root, relative))));
          }
        }
      } else {
        directories.push(base);
      }
    }
  }
  return {
    files: [...new Set(files)].sort(),
    dirs: [...new Set(directories)].sort(),
  };
}

function isDataDirectory(directory: string): boolean {
  if (directory === 'src/data') {
    return true;
  }
  return directory.startsWith('src/data/');
}

export {
  listEntries,
  listEntriesSliced,
  writeEntry,
  countEntries,
  countEntriesSliced,
  coveredPaths,
  coveredPathsSliced,
  locateRecords,
  globMatcher,
  formatFor,
  formatName,
};
