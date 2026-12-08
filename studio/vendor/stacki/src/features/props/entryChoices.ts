
import { assert } from '../../../shared/core/assert';
import { toArray, toRecord } from '../../../shared/core/record';
import { assetRelCandidates } from '../../ui/assetPath';
import { IMAGE_EXT } from '../../ui/AssetThumb';

export interface EntryChoice {
  readonly id: string;
  readonly title: string;
  readonly imageFiles: readonly string[];
}

export type EntryChoices =
  | { readonly kind: 'loading' }
  | { readonly kind: 'ready'; readonly entries: readonly EntryChoice[] }
  | { readonly kind: 'unavailable' };

const IMAGE_KEYS: readonly string[] = ['image', 'cover', 'thumbnail', 'photo', 'heroImage', 'hero', 'logo', 'avatar', 'banner'];

export function entryChoicesOf(answer: unknown): EntryChoices {
  const value = toRecord(answer);
  const list = value === undefined ? undefined : toArray(value['entries']);
  if (list === undefined) {
    return { kind: 'unavailable' };
  }
  const seen = new Set<string>();
  const entries: EntryChoice[] = [];
  for (const item of list) {
    const entry = entryChoiceOf(item);
    if (entry !== undefined && !seen.has(entry.id)) {
      seen.add(entry.id);
      entries.push(entry);
    }
  }
  assert(entries.length <= list.length, 'entryChoicesOf: one choice per entry at most');
  assert(seen.size === entries.length, 'entryChoicesOf: ids are unique');
  return { kind: 'ready', entries };
}

function entryChoiceOf(input: unknown): EntryChoice | undefined {
  const value = toRecord(input);
  if (value === undefined) {
    return undefined;
  }
  const id = value['id'];
  if (typeof id !== 'string' || id === '') {
    return undefined;
  }
  const title = typeof value['title'] === 'string' && value['title'].trim() !== '' ? value['title'].trim() : id;
  const file = typeof value['file'] === 'string' ? value['file'] : '';
  const folder = file.includes('/') ? file.slice(0, file.lastIndexOf('/')) : '';
  const image = entryImageOf(value['data']);
  return { id, title, imageFiles: image === undefined ? [] : assetRelCandidates(image, folder) };
}

export function entryImageOf(data: unknown): string | undefined {
  const record = toRecord(data);
  if (record === undefined) {
    return undefined;
  }
  const keys = [...IMAGE_KEYS.filter((key) => key in record), ...Object.keys(record).filter((key) => !IMAGE_KEYS.includes(key))];
  for (const key of keys) {
    const path = imagePathOf(record[key]);
    if (path !== undefined) {
      return path;
    }
  }
  return undefined;
}

function imagePathOf(value: unknown): string | undefined {
  if (typeof value === 'string') {
    const path = value.split(/[?#]/)[0] ?? '';
    return IMAGE_EXT.test(path) ? value : undefined;
  }
  const record = toRecord(value);
  if (record === undefined) {
    return undefined;
  }
  for (const key of ['src', 'url']) {
    const inner = record[key];
    if (typeof inner === 'string' && IMAGE_EXT.test(inner.split(/[?#]/)[0] ?? '')) {
      return inner;
    }
  }
  return undefined;
}

export function entryPromptKey(name: string): 'props.entry.chooseA' | 'props.entry.chooseAn' {
  assert(name.length > 0, 'entryPromptKey: a prop has a name');
  return /^[aeiou]/i.test(name) ? 'props.entry.chooseAn' : 'props.entry.chooseA';
}

export function entryPromptName(name: string): string {
  const words = name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[-_]+/g, ' ')
    .trim()
    .toLowerCase();
  return words === '' ? name : words;
}
