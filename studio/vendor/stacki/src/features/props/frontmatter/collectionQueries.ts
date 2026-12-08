import { assert } from '../../../../shared/core/assert';
import type { Usage } from '../../../../shared/engine/frontmatterManager/managerTypes';

const QUERY_FUNCTIONS: ReadonlySet<string> = new Set(['getCollection', 'getEntry', 'getLiveCollection', 'getLiveEntry', 'getEntryBySlug', 'getDataEntryById']);
const ENTRY_FUNCTIONS: ReadonlySet<string> = new Set(['getEntry', 'getLiveEntry', 'getEntryBySlug', 'getDataEntryById']);
export const COLLECTIONS_OFFERED_MAX = 4;
const CALL_CHARS_MAX = 240;

export interface CollectionQuery {
  readonly collection: string;
  readonly entry: string | undefined;
}

const NAME = /^[A-Za-z0-9_-]{1,120}$/;
const POSITIONAL = /^\s*\(\s*(['"`])([^'"`]+)\1\s*(?:,\s*(['"`])([^'"`]+)\3\s*)?[,)]/;
const OBJECT_FORM = /^\s*\(\s*\{([^}]*)\}/;

export function collectionQueries(source: string, imported: string, usages: readonly Usage[]): readonly CollectionQuery[] {
  if (!QUERY_FUNCTIONS.has(imported)) {
    return [];
  }
  const entryFunction = ENTRY_FUNCTIONS.has(imported);
  const found = new Map<string, { entries: Set<string>; unnamed: boolean }>();
  for (const usage of usages) {
    assert(usage.span.to <= source.length, 'A usage lies inside the file');
    const call = readCall(source.slice(usage.span.to, usage.span.to + CALL_CHARS_MAX));
    if (call === undefined) {
      continue;
    }
    const seen = found.get(call.collection) ?? { entries: new Set<string>(), unnamed: false };
    if (entryFunction && call.entry !== undefined) {
      seen.entries.add(call.entry);
    } else {
      seen.unnamed = true;
    }
    found.set(call.collection, seen);
  }
  const queries = [...found.entries()].slice(0, COLLECTIONS_OFFERED_MAX).map(([collection, seen]) => {
    const only = seen.entries.size === 1 && !seen.unnamed ? [...seen.entries][0] : undefined;
    return { collection, entry: only };
  });
  assert(queries.length <= COLLECTIONS_OFFERED_MAX, 'A row offers a bounded number of collections');
  return queries;
}

function readCall(after: string): { readonly collection: string; readonly entry: string | undefined } | undefined {
  const positional = POSITIONAL.exec(after);
  if (positional !== null) {
    const collection = positional[2] ?? '';
    if (!NAME.test(collection)) {
      return undefined;
    }
    const entry = positional[4];
    return { collection, entry: entry !== undefined && NAME.test(entry) ? entry : undefined };
  }
  const object = OBJECT_FORM.exec(after);
  if (object !== null) {
    const fields = object[1] ?? '';
    const collection = /\bcollection\s*:\s*(['"`])([^'"`]+)\1/.exec(fields)?.[2];
    if (collection === undefined || !NAME.test(collection)) {
      return undefined;
    }
    const entry = /\b(?:id|slug)\s*:\s*(['"`])([^'"`]+)\1/.exec(fields)?.[2];
    return { collection, entry: entry !== undefined && NAME.test(entry) ? entry : undefined };
  }
  return undefined;
}

export function contentConfigOf(files: readonly string[]): string | undefined {
  const current = files.find((file) => /^src\/content\.config\.(m?[jt]s)$/.test(file));
  if (current !== undefined) {
    return current;
  }
  return files.find((file) => /^src\/content\/config\.(m?[jt]s)$/.test(file));
}

export function collectionDefinition(config: string, collection: string): { readonly line: number; readonly base: string | undefined } | undefined {
  assert(NAME.test(collection), 'A collection name is a plain name');
  const escaped = collection.replace(/-/g, '\\-');
  const patterns = [
    new RegExp(`\\b(?:const|let|var)\\s+${escaped}\\s*=\\s*defineCollection`),
    new RegExp(`(?:^|[\\s{,])(['"]?)${escaped}\\1\\s*:\\s*defineCollection`, 'm'),
  ];
  const at = patterns.map((pattern) => pattern.exec(config)).find((match) => match !== null);
  if (at === undefined || at === null) {
    return undefined;
  }
  const start = at.index;
  const next = config.indexOf('defineCollection', start + at[0].length);
  const body = config.slice(start, next === -1 ? config.length : next);
  const base = /\bbase\s*:\s*(['"`])([^'"`]+)\1/.exec(body)?.[2];
  const line = config.slice(0, start).split('\n').length + (config[start] === '\n' ? 1 : 0);
  assert(line >= 1, 'A line is 1-based');
  return { line, base: base === undefined ? undefined : base.replace(/^\.\//, '').replace(/\/+$/, '') };
}

export function entryFileIn(files: readonly string[], folder: string, entry: string): string | undefined {
  assert(NAME.test(entry), 'An entry id is a plain name');
  const prefix = `${folder.replace(/\/+$/, '')}/`;
  return files.find(
    (file) => file.startsWith(prefix) && /\.(mdx?|markdoc|json|ya?ml|toml)$/i.test(file) && file.slice(prefix.length).replace(/\.[^.]+$/, '') === entry,
  );
}
