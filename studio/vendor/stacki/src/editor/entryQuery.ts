
import { assert } from '../../shared/core/assert';
import { COLLECTION_NAME_RE } from '../../shared/properties/propModel';
import { namesInScope, QUERY_MARK } from './dataScope';
import { parseDeclarations } from './dataSource';
import type { FrontmatterAddition, FrontmatterPart } from './frontmatterAdditions';

export interface EntryRead {
  readonly collection: string;
  readonly id: string;
}

const ENTRY_CALL = /^(?:await\s+)?getEntry\s*\(\s*(['"])([A-Za-z0-9_$-]+)\1\s*,\s*(['"])((?:(?!\3)[^\\\n])+)\3\s*\)\s*;?$/;
const ENTRY_ID_CHARS_MAX = 512;
const NAME_SUFFIX_MAX = 100;

export function entryReadOf(value: string): EntryRead | undefined {
  const match = ENTRY_CALL.exec(value.trim());
  if (match === null) {
    return undefined;
  }
  const collection = match[2];
  const id = match[4];
  if (collection === undefined || id === undefined) {
    return undefined;
  }
  assert(COLLECTION_NAME_RE.test(collection), 'entryReadOf: the collection is a name');
  return { collection, id };
}

export function entriesInScope(frontmatter: string | undefined): ReadonlyMap<string, EntryRead> {
  const out = new Map<string, EntryRead>();
  for (const [name, value] of parseDeclarations(frontmatter ?? '')) {
    const read = entryReadOf(value);
    if (read !== undefined) {
      out.set(name, read);
    }
  }
  return out;
}

export function entryOfExpression(expression: string, frontmatter: string | undefined): EntryRead | undefined {
  const name = expression.trim();
  if (!/^[A-Za-z_$][\w$]*$/.test(name)) {
    return entryReadOf(name);
  }
  return entriesInScope(frontmatter).get(name);
}

export function withEntryQuery<M extends FrontmatterPart>(model: M, entry: EntryRead): FrontmatterAddition<M> {
  assert(COLLECTION_NAME_RE.test(entry.collection), 'withEntryQuery: a collection name');
  assert(validEntryId(entry.id), 'withEntryQuery: an entry id that can be written as a string');
  const fm = model.extraFrontmatter || '';
  for (const [name, read] of entriesInScope(fm)) {
    if (read.collection === entry.collection && read.id === entry.id) {
      return { model, name };
    }
  }
  const name = entryQueryName(entry, namesInScope(fm, model.imports));
  const reads = model.imports.some((existing) => existing.name === 'getEntry' && existing.path === 'astro:content');
  const imported = { name: 'getEntry', imported: 'getEntry', path: 'astro:content', quote: "'", named: true };
  const gap = fm && !fm.endsWith('\n') ? '\n' : '';
  const query = `const ${name} = await getEntry('${entry.collection}', '${entry.id}'); // ${QUERY_MARK}`;
  const imports = reads ? model.imports : [...model.imports, imported];
  const next = { ...model, imports, extraFrontmatter: `${fm}${gap}${query}` };
  const written = entriesInScope(next.extraFrontmatter).get(name);
  assert(written?.collection === entry.collection, 'withEntryQuery: the query reads the collection');
  assert(written.id === entry.id, 'withEntryQuery: the query reads the entry');
  return { model: next, name };
}

export function validEntryId(id: string): boolean {
  return id.length > 0 && id.length <= ENTRY_ID_CHARS_MAX && !/['"\\\n\r`]/.test(id);
}

export function entryQueryName(entry: EntryRead, taken: ReadonlySet<string>): string {
  const camel = `${entry.collection}-${entry.id}`
    .replace(/[^A-Za-z0-9]+(.)?/g, (_whole: string, letter?: string) => (letter ? letter.toUpperCase() : ''))
    .replace(/^[0-9]+/, '');
  const base = camel === '' ? 'entry' : camel;
  if (!taken.has(base)) {
    return base;
  }
  for (let suffix = 2; suffix <= NAME_SUFFIX_MAX; suffix++) {
    const candidate = `${base}${suffix}`;
    if (!taken.has(candidate)) {
      return candidate;
    }
  }
  throw new Error(`No free name for ${base}: ${base}2 to ${base}${NAME_SUFFIX_MAX} are all taken`);
}
