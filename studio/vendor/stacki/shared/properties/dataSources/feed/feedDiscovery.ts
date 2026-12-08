import { assert } from '../../../core/assert';
import { decodeEntities } from './feedXml';

export const FEED_DISCOVERY_LIMITS = {
  pageCharsMax: 512 * 1024,
  linkTagsMax: 400,
  feedsMax: 8,
  titleCharsMax: 300,
  urlCharsMax: 2048,
} as const satisfies Record<string, number>;

export interface FoundFeed {
  readonly url: string;
  readonly title: string | undefined;
  readonly format: 'rss' | 'atom';
}

const FEED_TYPES: Readonly<Record<string, FoundFeed['format']>> = {
  'application/rss+xml': 'rss',
  'application/rdf+xml': 'rss',
  'application/atom+xml': 'atom',
};

export function discoverFeeds(html: string, pageUrl: string): readonly FoundFeed[] {
  const page = html.slice(0, FEED_DISCOVERY_LIMITS.pageCharsMax);
  const base = baseOf(page, pageUrl);
  const found: FoundFeed[] = [];
  const tags = page.matchAll(/<link\b([^<>]{0,4000})>/gi);
  let seen = 0;
  for (const tag of tags) {
    seen += 1;
    if (seen > FEED_DISCOVERY_LIMITS.linkTagsMax || found.length >= FEED_DISCOVERY_LIMITS.feedsMax) {
      break;
    }
    const feed = feedOf(attributesOf(tag[1] ?? ''), base);
    if (feed !== undefined && !found.some((each) => each.url === feed.url)) {
      found.push(feed);
    }
  }
  assert(found.length <= FEED_DISCOVERY_LIMITS.feedsMax, 'Discovery offers a bounded list');
  return found;
}

function feedOf(attributes: ReadonlyMap<string, string>, base: string): FoundFeed | undefined {
  const relations = (attributes.get('rel') ?? '').toLowerCase().split(/\s+/);
  const format = FEED_TYPES[(attributes.get('type') ?? '').trim().toLowerCase()];
  const href = attributes.get('href');
  if (!relations.includes('alternate') || format === undefined || href === undefined) {
    return undefined;
  }
  let url: URL;
  try {
    url = new URL(href.trim(), base);
  } catch {
    return undefined;
  }
  if (url.protocol !== 'https:' || url.username !== '' || url.password !== '' || url.href.length > FEED_DISCOVERY_LIMITS.urlCharsMax) {
    return undefined;
  }
  const title = attributes.get('title')?.replace(/\s+/g, ' ').trim().slice(0, FEED_DISCOVERY_LIMITS.titleCharsMax);
  return { url: url.href, title: title === '' ? undefined : title, format };
}

function attributesOf(text: string): ReadonlyMap<string, string> {
  const attributes = new Map<string, string>();
  for (const match of text.matchAll(/([A-Za-z_:][-\w:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g)) {
    const name = (match[1] ?? '').toLowerCase();
    if (!attributes.has(name)) {
      const raw = match[2] ?? match[3] ?? match[4] ?? '';
      attributes.set(name, decodeEntities(raw) ?? raw);
    }
  }
  return attributes;
}

function baseOf(page: string, pageUrl: string): string {
  const tag = /<base\b[^<>]{0,2000}>/i.exec(page);
  const href = tag === null ? undefined : attributesOf(tag[0]).get('href');
  if (href === undefined) {
    return pageUrl;
  }
  try {
    return new URL(href, pageUrl).href;
  } catch {
    return pageUrl;
  }
}
