import { assert } from '../../../shared/core/assert';
import type { SeoPage } from '../../../shared/properties/seo/seoContract';
import { routeMatcher } from '../../../shared/properties/seo/sitemap/sitemapRoutes';
import { rulePath } from '../../../shared/properties/seo/sitemap/sitemapRules';
import type { ScanPage } from '../../../shared/properties/projectScan';
import type { Translator } from '../../lib/i18n/localeContext';
import { pageDisplayLabel } from '../../lib/pageName';
import type { PageItem } from './sitemapTree';

const PAGES_FOLDER = 'src/pages/';

export interface PageFact {
  readonly title: string;
  readonly server: boolean;
  readonly page: ScanPage;
}

export interface PageFacts {
  readonly byPath: ReadonlyMap<string, PageFact>;
  readonly routes: readonly { readonly matches: (path: string) => boolean; readonly fact: PageFact }[];
}

export const NO_FACTS: PageFacts = { byPath: new Map(), routes: [] };

export function pageFacts(translate: Translator, input: { readonly pages: readonly SeoPage[]; readonly scan: readonly ScanPage[] }): PageFacts {
  if (input.scan.length === 0) {
    return NO_FACTS;
  }
  const byName = new Map(input.scan.map((page) => [page.name, page]));
  const byPath = new Map<string, PageFact>();
  const routes: { readonly matches: (path: string) => boolean; readonly fact: PageFact }[] = [];
  for (const page of input.pages) {
    const name = page.file.startsWith(PAGES_FOLDER) ? page.file.slice(PAGES_FOLDER.length) : undefined;
    const scanned = name === undefined ? undefined : byName.get(name);
    if (scanned === undefined) {
      continue;
    }
    const fact = { title: pageDisplayLabel(scanned, translate), server: scanned.rendering === 'server', page: scanned };
    byPath.set(rulePath(page.path), fact);
    if (page.kind === 'dynamic') {
      routes.push({ matches: routeMatcher(page.path), fact });
    }
  }
  assert(byPath.size <= input.pages.length, 'One fact per page at most');
  return { byPath, routes };
}

export function factOf(facts: PageFacts, item: Pick<PageItem, 'path' | 'kind'>): PageFact | undefined {
  const own = facts.byPath.get(item.path);
  if (own !== undefined) {
    return own;
  }
  return facts.routes.find((route) => route.matches(item.path))?.fact;
}

export type RowIcon = 'home' | 'page' | 'content' | 'link';

export function rowIcon(item: Pick<PageItem, 'path' | 'kind' | 'origin' | 'fromRoute'>): RowIcon {
  if (item.origin === 'extra') {
    return 'link';
  }
  if (item.kind === 'dynamic' || item.fromRoute === true) {
    return 'content';
  }
  return item.path === '/' ? 'home' : 'page';
}

export function rowTitle(facts: PageFacts, item: Pick<PageItem, 'path' | 'kind' | 'fromRoute'>): string | undefined {
  if (item.fromRoute === true) {
    return undefined;
  }
  return facts.byPath.get(item.path)?.title;
}

export function withFacts(items: readonly PageItem[], facts: PageFacts): readonly PageItem[] {
  if (facts.byPath.size === 0) {
    return items;
  }
  const server = (item: PageItem): boolean => factOf(facts, item)?.server === true;
  return items.map((item) => {
    const route = item.route;
    const joined = { ...item, server: server(item), title: rowTitle(facts, item) };
    return route === undefined ? joined : { ...joined, route: { ...route, pages: route.pages.map((page) => ({ ...page, server: server(page) })) } };
  });
}
