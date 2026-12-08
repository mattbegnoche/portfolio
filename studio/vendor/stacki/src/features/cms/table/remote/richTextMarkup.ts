import { assert } from '../../../../../shared/core/assert';
import { remoteList, remoteObject, type RemoteValue } from '../../../../../shared/properties/cmsRemoteSchema';
import { TABLE_LIMITS } from '../tableLimits';

export const RICH_TEXT_MARKUP_LIMITS = {
  nodesMax: 2_000,
} as const satisfies Record<string, number>;

const PORTABLE_MARKS: ReadonlyMap<string, string> = new Map([
  ['strong', 'strong'],
  ['em', 'em'],
  ['code', 'code'],
  ['underline', 'u'],
  ['strike-through', 's'],
]);

const LEXICAL_FORMATS: readonly (readonly [number, string])[] = [
  [1, 'strong'],
  [2, 'em'],
  [4, 's'],
  [8, 'u'],
  [16, 'code'],
  [32, 'sub'],
  [64, 'sup'],
];

const LEXICAL_BLOCKS: ReadonlySet<string> = new Set(['paragraph', 'heading', 'quote', 'listitem', 'code']);
const LEXICAL_LINKS: ReadonlySet<string> = new Set(['link', 'autolink']);

type Pending = { readonly kind: 'node'; readonly node: RemoteValue } | { readonly kind: 'close'; readonly tag: string };

export function richTextMarkup(value: RemoteValue | undefined): string {
  const parts: string[] = [];
  let length = 0;
  const add = (part: string): void => {
    parts.push(part);
    length += part.length;
  };
  let words = false;
  let links: ReadonlyMap<string, string> = new Map();
  const pending: Pending[] = value === undefined ? [] : [{ kind: 'node', node: value }];
  let visited = 0;
  for (; visited < RICH_TEXT_MARKUP_LIMITS.nodesMax && pending.length > 0 && length < TABLE_LIMITS.previewSourceCharsMax; visited++) {
    const next = pending.pop();
    assert(next !== undefined, 'richTextMarkup: the loop runs only while nodes are pending');
    if (next.kind === 'close') {
      add(`</${next.tag}>`);
      continue;
    }
    const list = remoteList(next.node);
    if (list !== undefined) {
      const kept = list.slice(0, RICH_TEXT_MARKUP_LIMITS.nodesMax);
      for (let index = kept.length - 1; index >= 0; index--) {
        const node = kept[index];
        if (node !== undefined) {
          pending.push({ kind: 'node', node });
        }
      }
      continue;
    }
    const object = remoteObject(next.node);
    if (object === undefined) {
      continue;
    }
    if (startsBlock(object) && words) {
      add('<br>');
    }
    const markDefinitions = remoteList(object['markDefs']);
    if (markDefinitions !== undefined) {
      links = portableLinks(markDefinitions);
    }
    const text = object['text'];
    if (typeof text === 'string') {
      add(leafMarkup(object, text, links));
      words = words || text.trim() !== '';
      continue;
    }
    if (object['type'] === 'linebreak') {
      add('<br>');
      continue;
    }
    const children = object['children'] ?? object['root'];
    const url = object['url'] ?? remoteObject(object['fields'])?.['url'];
    if (typeof url === 'string' && LEXICAL_LINKS.has(String(object['type']))) {
      add(`<a href="${escapeAttribute(url)}">`);
      pending.push({ kind: 'close', tag: 'a' });
    }
    if (children !== undefined) {
      pending.push({ kind: 'node', node: children });
    }
  }
  assert(parts.length <= visited * 2, 'richTextMarkup: each visited node adds at most two parts');
  return words ? parts.join('') : '';
}

function startsBlock(object: { readonly [key: string]: RemoteValue }): boolean {
  if (object['_type'] === 'block') {
    return true;
  }
  const type = object['type'];
  return typeof type === 'string' && LEXICAL_BLOCKS.has(type);
}

function leafMarkup(object: { readonly [key: string]: RemoteValue }, text: string, links: ReadonlyMap<string, string>): string {
  const tags: string[] = [];
  let href: string | undefined;
  for (const mark of remoteList(object['marks']) ?? []) {
    if (typeof mark !== 'string') {
      continue;
    }
    const tag = PORTABLE_MARKS.get(mark);
    if (tag !== undefined) {
      tags.push(tag);
    } else {
      href = links.get(mark) ?? href;
    }
  }
  const format = object['format'];
  if (typeof format === 'number' && Number.isSafeInteger(format)) {
    for (const [bit, tag] of LEXICAL_FORMATS) {
      if ((format & bit) === bit) {
        tags.push(tag);
      }
    }
  }
  const inner = tags.reduce((words, tag) => `<${tag}>${words}</${tag}>`, escapeText(text));
  return href === undefined ? inner : `<a href="${escapeAttribute(href)}">${inner}</a>`;
}

function portableLinks(markDefinitions: readonly RemoteValue[]): ReadonlyMap<string, string> {
  const links = new Map<string, string>();
  for (const definition of markDefinitions) {
    const object = remoteObject(definition);
    const key = object?.['_key'];
    const href = object?.['href'];
    if (typeof key === 'string' && typeof href === 'string') {
      links.set(key, href);
    }
  }
  return links;
}

function escapeText(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeAttribute(text: string): string {
  return escapeText(text).replace(/"/g, '&quot;');
}
