import { assert } from '../../../shared/core/assert';
import type { SeoPage } from '../../../shared/properties/seo/seoContract';
import { accessOf, groupNames } from '../../../shared/properties/seo/robots/robotsAccess';
import { CRAWLERS } from '../../../shared/properties/seo/robots/robotsCrawlers';
import type { RobotsGroup, RobotsOutline } from '../../../shared/properties/seo/robots/robotsDocument';
import type { AccessChoice } from '../../../shared/properties/seo/robots/robotsEdits';

export type CrawlerChoice = 'default' | 'allow' | 'block' | 'partly';

export function crawlerChoice(outline: RobotsOutline, agent: string): CrawlerChoice {
  const own = outline.groups.some((group) => groupNames(group, agent));
  if (!own) {
    return agent === '*' ? 'allow' : 'default';
  }
  const access = accessOf(outline, agent);
  return access === 'open' ? 'allow' : access === 'blocked' ? 'block' : 'partly';
}

export function kindChoice(outline: RobotsOutline, agents: readonly string[]): CrawlerChoice | 'mixed' {
  assert(agents.length > 0, 'A kind of crawler names some');
  const choices = new Set(agents.map((agent) => crawlerChoice(outline, agent)));
  const [first = 'default'] = choices;
  return choices.size === 1 ? first : 'mixed';
}

export function otherCrawlers(outline: RobotsOutline): readonly string[] {
  const known = new Set(['*', ...CRAWLERS.map((crawler) => crawler.agent.toLowerCase())]);
  const named = outline.groups.flatMap((group) => group.agents.map((agent) => agent.name));
  return [...new Map(named.filter((name) => name !== '' && !known.has(name.toLowerCase())).map((name) => [name.toLowerCase(), name])).values()];
}

function hasPathRules(group: RobotsGroup): boolean {
  return group.rules.some((rule) => rule.path !== '/' && rule.path !== '');
}

export function removesPathRules(outline: RobotsOutline, agents: readonly string[], access: AccessChoice): boolean {
  const wanted = new Set(agents.map((agent) => agent.toLowerCase()));
  return outline.groups.some((group) => {
    const named = group.agents.filter((agent) => wanted.has(agent.name.toLowerCase())).length;
    if (named === 0 || !hasPathRules(group)) {
      return false;
    }
    return named === group.agents.length || access !== 'default';
  });
}

export function pagePaths(pages: readonly SeoPage[]): readonly string[] {
  return pages
    .slice(0, CHOICES_MAX)
    .filter((page) => page.kind === 'page')
    .map((page) => page.path);
}

export interface PathChoice {
  readonly path: string;
  readonly folder: boolean;
}

const CHOICES_MAX = 2_000;

export function pathChoices(pages: readonly SeoPage[]): readonly PathChoice[] {
  const folders = new Set<string>();
  const single: PathChoice[] = [];
  for (const page of pages.slice(0, CHOICES_MAX)) {
    const parts = page.path.split('/').filter((part) => part !== '');
    for (let length = 1; length < parts.length; length += 1) {
      const folder = parts.slice(0, length);
      if (folder.every((part) => !part.includes('['))) {
        folders.add(`/${folder.join('/')}/`);
      }
    }
    if (page.kind === 'page' && !/[\s#]/.test(page.path)) {
      single.push({ path: page.path, folder: false });
    }
  }
  const listed = [...folders].filter((folder) => !/[\s#]/.test(folder)).sort((first, second) => first.localeCompare(second));
  return [...listed.map((path) => ({ path, folder: true })), ...single.filter((page) => !folders.has(page.path))];
}
