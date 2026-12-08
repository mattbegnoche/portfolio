
import { assert } from '../../shared/core/assert';
import { toRecord } from '../../shared/core/record';
import { DescribedError } from '../../shared/properties/describedError';
import { LINK_PREVIEW_LIMITS, videoHostOf, videoLinkOf, type LinkPreview, type VideoLink } from '../../shared/properties/linkPreview';
import type { ContentKind } from '../../shared/properties/safeFetch/contentKinds';
import { describeFetchProblem } from '../../shared/properties/safeFetch/fetchProblem';
import { safeFetch, type SafeFetch, type SafeFetchRequestInput } from '../lib/safeFetch/safeFetch';

export const LINK_PREVIEW_FETCH = {
  timeoutMs: 8_000,
  oembedBytesMax: 256 * 1024,
  pageBytesMax: 768 * 1024,
  thumbnailBytesMax: 1_500_000,
} as const satisfies Record<string, number>;

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const;

export async function fetchLinkPreview(url: string, fetcher: SafeFetch = safeFetch): Promise<LinkPreview | undefined> {
  const link = videoLinkOf(url);
  assert(link !== undefined, 'A link preview is asked for a video host link');
  const described = await fetchLinkPreviewDescribed(link, fetcher);
  if (described === undefined) {
    return undefined;
  }
  const description = textOf(described['description']) ?? (await fetchLinkPreviewDescription(link, fetcher));
  const thumbnail = await fetchLinkPreviewThumbnail(described['thumbnail_url'], fetcher);
  const title = textOf(described['title']) ?? link.url;
  const author = textOf(described['author_name']);
  const preview: LinkPreview = {
    url: link.url,
    title: clip(title, LINK_PREVIEW_LIMITS.titleCharsMax),
    source: link.host.name,
    ...(description === undefined ? {} : { description: clip(description, LINK_PREVIEW_LIMITS.descriptionCharsMax) }),
    ...(author === undefined ? {} : { author: clip(author, LINK_PREVIEW_LIMITS.authorCharsMax) }),
    ...(thumbnail === undefined ? {} : { thumbnail }),
  };
  assert(preview.title.length > 0, 'A card has a title');
  return preview;
}

async function fetchLinkPreviewDescribed(link: VideoLink, fetcher: SafeFetch): Promise<Record<string, unknown> | undefined> {
  const endpoint = new URL(link.host.oembed);
  endpoint.searchParams.set('url', link.url);
  assert(endpoint.protocol === 'https:', 'oEmbed endpoints are HTTPS');
  const reply = await fetcher(request(endpoint.href, 'json', { mode: 'whole', bytesMax: LINK_PREVIEW_FETCH.oembedBytesMax }, 'any'));
  if (!reply.ok) {
    if (reply.error.code === 'too-large') {
      throw new Error(`${link.host.name} sent an oversized description`);
    }
    throw new DescribedError(describeFetchProblem(reply.error));
  }
  const response = reply.value;
  if (response.status >= 400 && response.status < 500) {
    return undefined;
  }
  if (response.status < 200 || response.status >= 300) {
    throw new Error(`${link.host.name} returned ${response.status}`);
  }
  const parsed: unknown = JSON.parse(new TextDecoder().decode(response.body));
  return toRecord(parsed);
}

async function fetchLinkPreviewDescription(link: VideoLink, fetcher: SafeFetch): Promise<string | undefined> {
  const reply = await fetcher(request(link.url, 'html', { mode: 'prefix', bytesMax: LINK_PREVIEW_FETCH.pageBytesMax }, 'success'));
  if (!reply.ok) {
    return undefined;
  }
  if (videoHostOf(reply.value.host) === undefined) {
    return undefined;
  }
  return metaDescription(new TextDecoder().decode(reply.value.body));
}

async function fetchLinkPreviewThumbnail(input: unknown, fetcher: SafeFetch): Promise<string | undefined> {
  const address = textOf(input);
  if (address === undefined || !URL.canParse(address)) {
    return undefined;
  }
  if (new URL(address).protocol !== 'https:') {
    return undefined;
  }
  const reply = await fetcher(request(address, 'image', { mode: 'whole', bytesMax: LINK_PREVIEW_FETCH.thumbnailBytesMax }, 'success'));
  if (!reply.ok) {
    return undefined;
  }
  const known = IMAGE_TYPES.find((candidate) => candidate === reply.value.mediaType);
  return known === undefined ? undefined : `data:${known};base64,${Buffer.from(reply.value.body).toString('base64')}`;
}

export function metaDescription(html: string): string | undefined {
  for (const property of ['og:description', 'description', 'twitter:description']) {
    const tag = new RegExp(`<meta[^>]+(?:property|name)=["']${property}["'][^>]*>`, 'i').exec(html)?.[0];
    const content = tag === undefined ? undefined : /content=["']([^"']*)["']/i.exec(tag)?.[1];
    const text = content === undefined ? undefined : decodeEntities(content).trim();
    if (text !== undefined && text.length > 0) {
      return text;
    }
  }
  return undefined;
}

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|amp|quot|apos|lt|gt);/gi, (entity, code: string) => {
    const lower = code.toLowerCase();
    if (lower.startsWith('#x')) {
      return String.fromCodePoint(Number.parseInt(lower.slice(2), 16));
    }
    if (lower.startsWith('#')) {
      return String.fromCodePoint(Number.parseInt(lower.slice(1), 10));
    }
    const named: Record<string, string> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>' };
    return named[lower] ?? entity;
  });
}

function request(url: string, expect: ContentKind, body: SafeFetchRequestInput['body'], statuses: SafeFetchRequestInput['statuses']): SafeFetchRequestInput {
  return { url, expect, redirects: 'follow', statuses, body, secretHeaders: [], reach: 'public', timeoutMs: LINK_PREVIEW_FETCH.timeoutMs };
}

function textOf(input: unknown): string | undefined {
  return typeof input === 'string' && input.trim().length > 0 ? input.trim() : undefined;
}

function clip(text: string, charsMax: number): string {
  return text.length > charsMax ? text.slice(0, charsMax - 1) + '…' : text;
}
