import { assert } from '../../../shared/core/assert';

const OPEN_KEY = 'stacki.sitemap.open';
export const OPEN_ROWS_MAX = 400;
const KEY_CHARS_MAX = 2048;

export function toggledAfter(toggled: ReadonlySet<string>, key: string): ReadonlySet<string> {
  assert(key.length > 0, 'A row has a key');
  const next = new Set(toggled);
  if (!next.delete(key)) {
    next.add(key);
  }
  const kept = [...next].slice(-OPEN_ROWS_MAX);
  assert(kept.length <= OPEN_ROWS_MAX, 'The remembered rows are bounded');
  return new Set(kept);
}

export function parseOpen(raw: unknown): ReadonlySet<string> {
  if (!Array.isArray(raw)) {
    return new Set();
  }
  const keys: string[] = [];
  for (const each of raw.slice(-OPEN_ROWS_MAX)) {
    if (typeof each === 'string' && each.length > 0 && each.length <= KEY_CHARS_MAX) {
      keys.push(each);
    }
  }
  return new Set(keys);
}

export function rememberedOpen(project: string | undefined): ReadonlySet<string> {
  if (project === undefined) {
    return new Set();
  }
  try {
    const text = window.localStorage.getItem(`${OPEN_KEY}:${project}`);
    if (text === null) {
      return new Set();
    }
    const raw: unknown = JSON.parse(text);
    return parseOpen(raw);
  } catch {
    return new Set();
  }
}

export function rememberOpen(project: string | undefined, toggled: ReadonlySet<string>): void {
  if (project === undefined) {
    return;
  }
  try {
    window.localStorage.setItem(`${OPEN_KEY}:${project}`, JSON.stringify([...toggled]));
  } catch {
  }
}
