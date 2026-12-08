import type { PreviewRow } from '../../../shared/properties/seo/seoContract';
import { SEO_LIMITS } from '../../../shared/properties/seo/seoLimits';
import { isLeftOut, listNames } from '../../../shared/properties/seo/sitemap/sitemapRules';
import { siteUrl, type SiteModel } from './siteModel';

export interface PreviewInput {
  readonly filter: 'none' | 'managed' | 'list' | 'custom';
  readonly rules: readonly string[];
  readonly extraUrls: readonly string[];
}

function pathOfUrl(url: string): string {
  try {
    return new URL(url).pathname;
  } catch {
    return url;
  }
}

export function previewSitemap(model: SiteModel, input: PreviewInput): readonly PreviewRow[] {
  const stateOf = (pathname: string): PreviewRow['state'] => {
    if (input.filter === 'custom') {
      return 'unknown';
    }
    if (input.filter === 'list') {
      return input.rules.some((entry) => listNames(entry, pathname)) ? 'out' : 'in';
    }
    return input.filter === 'managed' && isLeftOut(input.rules, pathname) ? 'out' : 'in';
  };
  const rows = new Map<string, PreviewRow>();
  const home = model.base;
  for (const page of model.pages) {
    const listed = home !== '/' && (page.path === home || page.path === `${home}/`) ? `${home}/` : page.path;
    const url = siteUrl(model.site, listed) ?? listed;
    const state = page.kind === 'dynamic' ? 'unknown' : stateOf(pathOfUrl(url));
    rows.set(url, { url, path: listed, state, from: page.kind });
  }
  for (const url of input.extraUrls) {
    if (!rows.has(url)) {
      rows.set(url, { url, path: pathOfUrl(url), state: stateOf(pathOfUrl(url)), from: 'extra' });
    }
  }
  return [...rows.values()].sort((first, second) => first.path.localeCompare(second.path, 'en', { numeric: true })).slice(0, SEO_LIMITS.entriesShownMax);
}
