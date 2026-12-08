import { FEED_LIMITS, feedAssert, type FeedResult } from './feedLimits';
import { firstImageOf, feedDate, htmlToText, linkSlugOf, plainLines, plainText, safeLink, slugOf } from './feedText';
import { FEED_NAMESPACES, decodeFeedBytes, parseXml, type XmlElement } from './feedXml';

export type FeedFormat = 'rss' | 'rdf' | 'atom';

export interface FeedItem {
  readonly id: string;
  readonly guid: string | undefined;
  readonly title: string;
  readonly link: string | undefined;
  readonly published: string | undefined;
  readonly updated: string | undefined;
  readonly author: string | undefined;
  readonly summary: string | undefined;
  readonly content: string | undefined;
  readonly categories: readonly string[];
  readonly image: string | undefined;
  readonly enclosure: string | undefined;
  readonly enclosureType: string | undefined;
}

export interface ParsedFeed {
  readonly format: FeedFormat;
  readonly title: string;
  readonly link: string | undefined;
  readonly description: string | undefined;
  readonly items: readonly FeedItem[];
}

export const FEED_ID_SOURCES = ['link', 'guid', 'title'] as const;
export type FeedIdSource = (typeof FEED_ID_SOURCES)[number];

export interface FeedReadOptions {
  readonly base: string | undefined;
  readonly idFrom: FeedIdSource;
}

export function readFeed(bytes: Uint8Array, options: FeedReadOptions): FeedResult<ParsedFeed> {
  const text = decodeFeedBytes(bytes);
  if (!text.ok) {
    return text;
  }
  const root = parseXml(text.value);
  if (!root.ok) {
    return root;
  }
  return feedOf(root.value, options);
}

export function suggestedIdSource(feed: Pick<ParsedFeed, 'items'>): FeedIdSource {
  for (const source of FEED_ID_SOURCES) {
    const seen = new Set<string>();
    let usable = true;
    for (const item of feed.items) {
      const slug = rawSlug(item, source);
      if (slug === '' || seen.has(slug)) {
        usable = false;
        break;
      }
      seen.add(slug);
    }
    if (usable) {
      return source;
    }
  }
  return 'title';
}

export function withIdSource(items: readonly FeedItem[], idFrom: FeedIdSource): readonly FeedItem[] {
  const ids = uniqueIds(items, idFrom);
  feedAssert(ids.length === items.length, 'Every item gets one address');
  return items.map((item, index) => ({ ...item, id: ids[index] ?? item.id }));
}

export function feedItemData(item: FeedItem): Record<string, unknown> {
  const data: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(item)) {
    if (value !== undefined && key !== 'id') {
      data[key] = value;
    }
  }
  return data;
}


const RSS_NAMESPACES = ['', FEED_NAMESPACES.rss1, FEED_NAMESPACES.rss090];

function feedOf(root: XmlElement, options: FeedReadOptions): FeedResult<ParsedFeed> {
  if (root.local === 'feed' && root.namespace === FEED_NAMESPACES.atom) {
    return atomFeed(root, options);
  }
  if (root.local === 'rss' && root.namespace === '') {
    const channel = child(root, RSS_NAMESPACES, 'channel');
    if (channel === undefined) {
      return notFeed();
    }
    return rssFeed('rss', channel, children(channel, RSS_NAMESPACES, 'item'), options);
  }
  if (root.local === 'RDF' && root.namespace === FEED_NAMESPACES.rdf) {
    const channel = child(root, RSS_NAMESPACES, 'channel');
    if (channel === undefined) {
      return notFeed();
    }
    return rssFeed('rdf', channel, children(root, RSS_NAMESPACES, 'item'), options);
  }
  return notFeed();
}

function rssFeed(format: 'rss' | 'rdf', channel: XmlElement, elements: readonly XmlElement[], options: FeedReadOptions): FeedResult<ParsedFeed> {
  if (elements.length > FEED_LIMITS.itemsMax) {
    return tooManyItems();
  }
  const base = options.base;
  const link = safeLink(textOf(child(channel, RSS_NAMESPACES, 'link')), base) ?? atomLink(channel, 'alternate', base);
  const fallbackAuthor = rssAuthor(channel);
  const items = elements.map((element) => rssItem(element, base, fallbackAuthor));
  return finished(format, {
    title: plainText(textOf(child(channel, RSS_NAMESPACES, 'title')) ?? '', FEED_LIMITS.titleCharsMax),
    link,
    description: optionalText(htmlToText(textOf(child(channel, RSS_NAMESPACES, 'description')) ?? '')),
    items,
    idFrom: options.idFrom,
  });
}

function rssItem(item: XmlElement, base: string | undefined, fallbackAuthor: string | undefined): FeedItem {
  const guidElement = child(item, RSS_NAMESPACES, 'guid');
  const guid = optionalText(plainText(textOf(guidElement) ?? attribute(item, FEED_NAMESPACES.rdf, 'about') ?? '', FEED_LIMITS.urlCharsMax));
  const permalink = guidElement !== undefined && attribute(guidElement, '', 'isPermaLink')?.toLowerCase() !== 'false' ? safeLink(guid, base) : undefined;
  const link = safeLink(textOf(child(item, RSS_NAMESPACES, 'link')), base) ?? atomLink(item, 'alternate', base) ?? permalink;
  const description = textOf(child(item, RSS_NAMESPACES, 'description'));
  const encoded = textOf(child(item, [FEED_NAMESPACES.content], 'encoded'));
  const enclosure = child(item, RSS_NAMESPACES, 'enclosure');
  const enclosureLink = safeLink(attribute(enclosure, '', 'url'), base);
  const enclosureType = optionalText(plainText(attribute(enclosure, '', 'type') ?? '', 100));
  const imageEnclosure = enclosureType?.startsWith('image/') === true ? enclosureLink : undefined;
  const categories = [...children(item, RSS_NAMESPACES, 'category'), ...children(item, [FEED_NAMESPACES.dc], 'subject')].map((each) => textOf(each) ?? '');
  return {
    id: '',
    guid,
    title: plainText(textOf(child(item, RSS_NAMESPACES, 'title')) ?? '', FEED_LIMITS.titleCharsMax),
    link,
    published: feedDate(textOf(child(item, RSS_NAMESPACES, 'pubDate')) ?? textOf(child(item, [FEED_NAMESPACES.dc], 'date'))),
    updated: feedDate(textOf(child(item, [FEED_NAMESPACES.atom], 'updated')) ?? textOf(child(item, [FEED_NAMESPACES.dc], 'modified'))),
    author: rssAuthor(item) ?? fallbackAuthor,
    summary: optionalText(htmlToText(description ?? '')),
    content: optionalText(htmlToText(encoded ?? '')),
    categories: categoryList(categories),
    image:
      imageEnclosure ??
      mediaImage(item, base) ??
      safeLink(attribute(child(item, [FEED_NAMESPACES.itunes], 'image'), '', 'href'), base) ??
      firstImageOf(encoded ?? description, base),
    enclosure: imageEnclosure === undefined ? enclosureLink : undefined,
    enclosureType: imageEnclosure === undefined && enclosureLink !== undefined ? enclosureType : undefined,
  };
}

function rssAuthor(element: XmlElement): string | undefined {
  const written =
    textOf(child(element, [FEED_NAMESPACES.dc], 'creator')) ??
    textOf(child(element, RSS_NAMESPACES, 'author')) ??
    textOf(child(element, [FEED_NAMESPACES.itunes], 'author')) ??
    textOf(child(child(element, [FEED_NAMESPACES.atom], 'author'), [FEED_NAMESPACES.atom], 'name'));
  return optionalText(plainText(written ?? '', FEED_LIMITS.authorCharsMax));
}

function atomFeed(feed: XmlElement, options: FeedReadOptions): FeedResult<ParsedFeed> {
  const entries = children(feed, [FEED_NAMESPACES.atom], 'entry');
  if (entries.length > FEED_LIMITS.itemsMax) {
    return tooManyItems();
  }
  const base = options.base;
  const feedAuthor = atomAuthor(feed);
  return finished('atom', {
    title: plainText(atomText(child(feed, [FEED_NAMESPACES.atom], 'title')) ?? '', FEED_LIMITS.titleCharsMax),
    link: atomLink(feed, 'alternate', base),
    description: optionalText(atomText(child(feed, [FEED_NAMESPACES.atom], 'subtitle')) ?? ''),
    items: entries.map((entry) => atomEntry(entry, base, feedAuthor)),
    idFrom: options.idFrom,
  });
}

function atomEntry(entry: XmlElement, base: string | undefined, feedAuthor: string | undefined): FeedItem {
  const atom = [FEED_NAMESPACES.atom];
  const enclosureElement = children(entry, atom, 'link').find((link) => attribute(link, '', 'rel') === 'enclosure');
  const enclosureLink = safeLink(attribute(enclosureElement, '', 'href'), base);
  const enclosureType = optionalText(plainText(attribute(enclosureElement, '', 'type') ?? '', 100));
  const imageEnclosure = enclosureType?.startsWith('image/') === true ? enclosureLink : undefined;
  const contentElement = child(entry, atom, 'content');
  const content = attribute(contentElement, '', 'src') === undefined ? atomText(contentElement) : undefined;
  const group = child(entry, [FEED_NAMESPACES.media], 'group');
  const mediaDescription = textOf(child(group, [FEED_NAMESPACES.media], 'description')) ?? textOf(child(entry, [FEED_NAMESPACES.media], 'description'));
  const categories = children(entry, atom, 'category').map((category) => attribute(category, '', 'label') ?? attribute(category, '', 'term') ?? '');
  return {
    id: '',
    guid: optionalText(plainText(textOf(child(entry, atom, 'id')) ?? '', FEED_LIMITS.urlCharsMax)),
    title: plainText(atomText(child(entry, atom, 'title')) ?? '', FEED_LIMITS.titleCharsMax),
    link: atomLink(entry, 'alternate', base),
    published: feedDate(textOf(child(entry, atom, 'published')) ?? textOf(child(entry, [FEED_NAMESPACES.dc], 'date'))),
    updated: feedDate(textOf(child(entry, atom, 'updated'))),
    author: atomAuthor(entry) ?? feedAuthor,
    summary: optionalText(atomText(child(entry, atom, 'summary')) ?? (mediaDescription === undefined ? '' : plainLines(mediaDescription))),
    content: optionalText(content ?? ''),
    categories: categoryList(categories),
    image: imageEnclosure ?? mediaImage(group, base) ?? mediaImage(entry, base) ?? firstImageOf(rawHtml(contentElement), base),
    enclosure: imageEnclosure === undefined ? enclosureLink : undefined,
    enclosureType: imageEnclosure === undefined && enclosureLink !== undefined ? enclosureType : undefined,
  };
}

function atomAuthor(element: XmlElement): string | undefined {
  const name = textOf(child(child(element, [FEED_NAMESPACES.atom], 'author'), [FEED_NAMESPACES.atom], 'name'));
  return optionalText(plainText(name ?? '', FEED_LIMITS.authorCharsMax));
}

function atomText(element: XmlElement | undefined): string | undefined {
  if (element === undefined) {
    return undefined;
  }
  const type = (attribute(element, '', 'type') ?? 'text').toLowerCase();
  if (type === 'xhtml') {
    return htmlToText(markupOf(element));
  }
  const text = textOf(element) ?? '';
  return type === 'html' || type === 'text/html' ? htmlToText(text) : plainLines(text);
}

function rawHtml(element: XmlElement | undefined): string | undefined {
  if (element === undefined) {
    return undefined;
  }
  return attribute(element, '', 'type') === 'xhtml' ? markupOf(element) : textOf(element);
}

function atomLink(element: XmlElement, relation: string, base: string | undefined): string | undefined {
  const links = children(element, [FEED_NAMESPACES.atom], 'link').filter((link) => (attribute(link, '', 'rel') ?? 'alternate') === relation);
  const page = links.find((link) => (attribute(link, '', 'type') ?? 'text/html').includes('html')) ?? links[0];
  return safeLink(attribute(page, '', 'href'), base);
}

function mediaImage(element: XmlElement | undefined, base: string | undefined): string | undefined {
  const media = [FEED_NAMESPACES.media];
  const content = children(element, media, 'content').find(
    (each) => attribute(each, '', 'medium') === 'image' || (attribute(each, '', 'type') ?? '').startsWith('image/'),
  );
  const thumbnail = child(element, media, 'thumbnail');
  return safeLink(attribute(content, '', 'url'), base) ?? safeLink(attribute(thumbnail, '', 'url'), base);
}

function categoryList(raw: readonly string[]): readonly string[] {
  const categories: string[] = [];
  for (const each of raw) {
    const category = plainText(each, FEED_LIMITS.categoryCharsMax);
    if (category !== '' && !categories.includes(category)) {
      categories.push(category);
    }
    if (categories.length >= FEED_LIMITS.categoriesMax) {
      break;
    }
  }
  return categories;
}


function finished(
  format: FeedFormat,
  feed: {
    readonly title: string;
    readonly link: string | undefined;
    readonly description: string | undefined;
    readonly items: readonly FeedItem[];
    readonly idFrom: FeedIdSource;
  },
): FeedResult<ParsedFeed> {
  feedAssert(feed.items.length <= FEED_LIMITS.itemsMax, 'Items were counted before they were read');
  const items = withIdSource(feed.items, feed.idFrom);
  return { ok: true, value: { format, title: feed.title, link: feed.link, description: feed.description, items } };
}

function uniqueIds(items: readonly FeedItem[], idFrom: FeedIdSource): readonly string[] {
  const used = new Set<string>();
  const ids: string[] = [];
  for (const [index, item] of items.entries()) {
    const wanted = addressOf(item, idFrom) || 'item-' + String(index + 1);
    let id = wanted;
    for (let suffix = 2; used.has(id) && suffix <= items.length + 1; suffix += 1) {
      id = wanted.slice(0, FEED_LIMITS.idCharsMax - 1 - String(suffix).length) + '-' + String(suffix);
    }
    feedAssert(!used.has(id), 'Every page address in a feed is unique');
    used.add(id);
    ids.push(id);
  }
  return ids;
}

function addressOf(item: FeedItem, idFrom: FeedIdSource): string {
  const order = [idFrom, ...FEED_ID_SOURCES.filter((source) => source !== idFrom)];
  for (const source of order) {
    const slug = rawSlug(item, source);
    if (slug !== '') {
      return slug;
    }
  }
  return '';
}

function rawSlug(item: FeedItem, source: FeedIdSource): string {
  switch (source) {
    case 'link':
      return item.link === undefined ? '' : linkSlugOf(item.link);
    case 'guid':
      if (item.guid === undefined) {
        return '';
      }
      return /^https?:\/\//i.test(item.guid) ? linkSlugOf(item.guid) : slugOf(item.guid);
    case 'title':
      return slugOf(item.title);
    default: {
      const exhaustive: never = source;
      return exhaustive;
    }
  }
}


function child(element: XmlElement | undefined, namespaces: readonly string[], local: string): XmlElement | undefined {
  return children(element, namespaces, local)[0];
}

function children(element: XmlElement | undefined, namespaces: readonly string[], local: string): readonly XmlElement[] {
  if (element === undefined) {
    return [];
  }
  const found: XmlElement[] = [];
  for (const node of element.children) {
    if (node.kind === 'element' && node.local === local && namespaces.includes(node.namespace)) {
      found.push(node);
    }
  }
  return found;
}

function attribute(element: XmlElement | undefined, namespace: string, local: string): string | undefined {
  return element?.attributes.find((each) => each.local === local && each.namespace === namespace)?.value;
}

function textOf(element: XmlElement | undefined): string | undefined {
  if (element === undefined) {
    return undefined;
  }
  let text = '';
  for (const node of element.children) {
    if (node.kind === 'text') {
      text += node.text;
    }
  }
  return text === '' ? undefined : text;
}

function markupOf(element: XmlElement): string {
  const out: string[] = [];
  const pending: (XmlElement['children'][number] | { readonly kind: 'close'; readonly local: string })[] = [...element.children].reverse();
  for (let steps = 0; pending.length > 0 && steps <= 2 * FEED_LIMITS.nodesMax; steps += 1) {
    const node = pending.pop();
    feedAssert(node !== undefined, 'A pending node is there');
    if (node.kind === 'text') {
      out.push(node.text.replace(/&/g, '&amp;').replace(/</g, '&lt;'));
    } else if (node.kind === 'close') {
      out.push('</' + node.local + '>');
    } else {
      const source = node.attributes.find((each) => each.local === 'src' && each.namespace === '');
      out.push('<' + node.local + (source === undefined ? '' : ' src="' + source.value.replace(/"/g, '&quot;') + '"') + '>');
      pending.push({ kind: 'close', local: node.local });
      pending.push(...[...node.children].reverse());
    }
  }
  return out.join('');
}

function optionalText(text: string): string | undefined {
  return text === '' ? undefined : text;
}

function notFeed(): FeedResult<ParsedFeed> {
  return { ok: false, error: { code: 'not-a-feed', at: undefined } };
}

function tooManyItems(): FeedResult<ParsedFeed> {
  return { ok: false, error: { code: 'too-many-items', at: undefined } };
}
