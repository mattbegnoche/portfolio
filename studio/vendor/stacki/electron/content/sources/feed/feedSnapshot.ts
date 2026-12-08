import { assert } from '../../../../shared/core/assert';
import { FEED_LIMITS } from '../../../../shared/properties/dataSources/feed/feedLimits';
import { feedItemData, type FeedItem } from '../../../../shared/properties/dataSources/feed/feedRead';
import type { SourceConfig } from '../../../../shared/properties/cmsSources/sourceConfig';

export const FEED_SNAPSHOT_LIMITS = {
  bytesMax: FEED_LIMITS.bytesMax,
  itemsMax: 200,
} as const satisfies Record<string, number>;

export interface FeedRows {
  readonly url: string;
  readonly title: string;
  readonly fetchedAtMs: number;
  readonly items: readonly FeedItem[];
}

type FeedConfig = Extract<SourceConfig, { readonly kind: 'rss-feed' }>;

export function snapshotPathFor(collection: string): string {
  assert(/^[A-Za-z_][\w-]{0,127}$/.test(collection), 'A snapshot is named by its collection');
  return `src/data/${collection}.snapshot.json`;
}

export function previewCachePathFor(collection: string): string {
  assert(/^[A-Za-z_][\w-]{0,127}$/.test(collection), 'A preview cache is named by its collection');
  return `.stacki/preview/sources/${collection}.json`;
}

export function rowsFileOf(config: FeedConfig, collection: string): string {
  return config.snapshot ?? previewCachePathFor(collection);
}

export function snapshotText(rows: FeedRows): string {
  assert(Number.isSafeInteger(rows.fetchedAtMs), 'A snapshot says when it was fetched');
  const items = rows.items.slice(0, FEED_SNAPSHOT_LIMITS.itemsMax);
  let kept = items.length;
  for (let attempt = 0; attempt <= FEED_SNAPSHOT_LIMITS.itemsMax; attempt += 1) {
    const text = textOf(rows, items.slice(0, kept));
    if (Buffer.byteLength(text, 'utf8') <= FEED_SNAPSHOT_LIMITS.bytesMax) {
      return text;
    }
    assert(kept > 0, 'An empty snapshot always fits its bound');
    kept = Math.min(kept - 1, Math.floor((kept * 3) / 4));
  }
  throw new Error('An empty snapshot always fits its bound.');
}

function textOf(rows: FeedRows, items: readonly FeedItem[]): string {
  const body = {
    stacki: 1,
    kind: 'rss-feed',
    url: rows.url,
    title: rows.title,
    fetchedAt: new Date(rows.fetchedAtMs).toISOString(),
    items: items.map((item) => ({ id: item.id, ...feedItemData(item) })),
  };
  return `${JSON.stringify(body, undefined, 2)}\n`;
}

export function parseSnapshot(text: string): FeedRows | undefined {
  if (text.length > FEED_SNAPSHOT_LIMITS.bytesMax) {
    return undefined;
  }
  let parsed: unknown;
  try {
    const value: unknown = JSON.parse(text);
    parsed = value;
  } catch {
    return undefined;
  }
  const value = plainRecord(parsed);
  if (value === undefined || value['stacki'] !== 1 || value['kind'] !== 'rss-feed') {
    return undefined;
  }
  const fetchedAtMs = Date.parse(String(value['fetchedAt']));
  const list = value['items'];
  if (!Number.isFinite(fetchedAtMs) || !Array.isArray(list) || list.length > FEED_SNAPSHOT_LIMITS.itemsMax) {
    return undefined;
  }
  const items: FeedItem[] = [];
  for (const each of list) {
    const item = itemOf(each);
    if (item === undefined) {
      return undefined;
    }
    items.push(item);
  }
  return {
    url: boundedString(value['url'], FEED_LIMITS.urlCharsMax) ?? '',
    title: boundedString(value['title'], FEED_LIMITS.titleCharsMax) ?? '',
    fetchedAtMs,
    items,
  };
}

function itemOf(input: unknown): FeedItem | undefined {
  const value = plainRecord(input);
  const id = value?.['id'];
  if (value === undefined || typeof id !== 'string' || !/^[a-z0-9][a-z0-9-]{0,127}$/.test(id)) {
    return undefined;
  }
  const categories = value['categories'] ?? [];
  if (!Array.isArray(categories) || categories.length > FEED_LIMITS.categoriesMax) {
    return undefined;
  }
  const words = (key: string, max: number) => boundedString(value[key], max);
  return {
    id,
    guid: words('guid', FEED_LIMITS.urlCharsMax),
    title: words('title', FEED_LIMITS.titleCharsMax) ?? '',
    link: link(value['link']),
    published: words('published', 100),
    updated: words('updated', 100),
    author: words('author', FEED_LIMITS.authorCharsMax),
    summary: words('summary', FEED_LIMITS.fieldCharsMax),
    content: words('content', FEED_LIMITS.fieldCharsMax),
    categories: categories.flatMap((category) => {
      const text = boundedString(category, FEED_LIMITS.categoryCharsMax);
      return text === undefined ? [] : [text];
    }),
    image: link(value['image']),
    enclosure: link(value['enclosure']),
    enclosureType: words('enclosureType', 100),
  };
}

function link(input: unknown): string | undefined {
  const text = boundedString(input, FEED_LIMITS.urlCharsMax);
  return text !== undefined && /^https?:\/\//i.test(text) ? text : undefined;
}

function boundedString(input: unknown, max: number): string | undefined {
  return typeof input === 'string' && input.length <= max ? input : undefined;
}

function plainRecord(input: unknown): Readonly<Record<string, unknown>> | undefined {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return undefined;
  }
  return Object.fromEntries(Object.entries(input));
}
