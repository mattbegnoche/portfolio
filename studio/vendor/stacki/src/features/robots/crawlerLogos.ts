import { assert } from '../../../shared/core/assert';
import { CRAWLERS, type CrawlerKind } from '../../../shared/properties/seo/robots/robotsCrawlers';
import type { BrandSlug } from '../../ui/brandLogos/brandLogoTable';

export const CRAWLER_FALLBACK_ICONS = ['search', 'robot', 'globe'] as const;
export type CrawlerFallbackIcon = (typeof CRAWLER_FALLBACK_ICONS)[number];

export type CrawlerLook = { readonly kind: 'mark'; readonly slug: BrandSlug } | { readonly kind: 'icon'; readonly icon: CrawlerFallbackIcon };

type ListedAgent = (typeof CRAWLERS)[number]['agent'];

export const CRAWLER_LOOKS: Readonly<Record<ListedAgent, CrawlerLook>> = {
  Googlebot: { kind: 'mark', slug: 'google' },
  Bingbot: { kind: 'mark', slug: 'bing' },
  DuckDuckBot: { kind: 'mark', slug: 'duckduckgo' },
  Applebot: { kind: 'mark', slug: 'apple' },
  GPTBot: { kind: 'mark', slug: 'openai' },
  ClaudeBot: { kind: 'mark', slug: 'anthropic' },
  'Google-Extended': { kind: 'mark', slug: 'googlegemini' },
  'Applebot-Extended': { kind: 'mark', slug: 'apple' },
  CCBot: { kind: 'icon', icon: 'globe' },
  'meta-externalagent': { kind: 'mark', slug: 'meta' },
  Bytespider: { kind: 'mark', slug: 'bytedance' },
  'OAI-SearchBot': { kind: 'mark', slug: 'openai' },
  'ChatGPT-User': { kind: 'mark', slug: 'openai' },
  'Claude-SearchBot': { kind: 'mark', slug: 'claude' },
  'Claude-User': { kind: 'mark', slug: 'claude' },
  PerplexityBot: { kind: 'mark', slug: 'perplexity' },
  'Perplexity-User': { kind: 'mark', slug: 'perplexity' },
};

export function crawlerLook(agent: string): CrawlerLook {
  assert(agent.length > 0, 'crawlerLook: a crawler has a name');
  const listed = CRAWLERS.find((crawler) => crawler.agent.toLowerCase() === agent.toLowerCase());
  return listed === undefined ? { kind: 'icon', icon: 'robot' } : CRAWLER_LOOKS[listed.agent];
}

export const KIND_ICONS: Readonly<Record<CrawlerKind | 'everyone', 'globe' | 'search' | 'brain' | 'searchIntelligence'>> = {
  everyone: 'globe',
  search: 'search',
  'ai-training': 'brain',
  'ai-search': 'searchIntelligence',
};
