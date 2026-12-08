import { assert } from '../../../shared/core/assert';
import { ruleCovers, rulePath } from '../../../shared/properties/seo/sitemap/sitemapRules';

export interface PageItem {
  readonly path: string;
  readonly url: string;
  readonly listed: 'in' | 'out' | 'unknown';
  readonly kind: 'page' | 'dynamic';
  readonly why?: string | undefined;
  readonly hints?: string | undefined;
  readonly route?: RouteItem | undefined;
  readonly noindex?: boolean | undefined;
  readonly compared?: 'result-only' | 'pages-only' | undefined;
  readonly origin?: 'extra' | undefined;
  readonly fromRoute?: boolean | undefined;
  readonly server?: boolean | undefined;
  readonly title?: string | undefined;
}

export interface RouteItem {
  readonly label: string;
  readonly total: number | undefined;
  readonly pages: readonly PageItem[];
}

export interface FolderRow {
  readonly kind: 'folder';
  readonly path: string;
  readonly depth: number;
  readonly pages: readonly PageItem[];
  readonly index: PageItem | undefined;
}

export interface PageRow {
  readonly kind: 'page';
  readonly path: string;
  readonly depth: number;
  readonly page: PageItem;
}

export type TreeRow = FolderRow | PageRow;

const DEPTH_MAX = 12;

export function pathOf(url: string): string {
  let pathname = url;
  try {
    pathname = new URL(url).pathname;
  } catch {
    pathname = url;
  }
  return rulePath(pathname === '' ? '/' : pathname);
}

function folderOf(path: string, depth: number): string {
  return `/${path
    .split('/')
    .slice(1, depth + 2)
    .join('/')}`;
}

function isIndexOf(item: PageItem, folder: string): boolean {
  return item.path === folder && item.kind === 'page' && item.origin === undefined && item.fromRoute !== true;
}

export function treeRows(items: readonly PageItem[], base: string): readonly TreeRow[] {
  const skip = base === '/' ? 0 : base.split('/').length - 1;
  const folders = new Set<string>();
  for (const item of items) {
    const parts = item.path.split('/').filter((part) => part !== '');
    for (let length = skip + 1; length < parts.length && length <= DEPTH_MAX; length += 1) {
      folders.add(`/${parts.slice(0, length).join('/')}`);
    }
  }
  const sorted = [...items].sort((first, second) => first.path.localeCompare(second.path, 'en', { numeric: true }));
  const under = (folder: string): readonly PageItem[] => sorted.filter((item) => item.path === folder || item.path.startsWith(`${folder}/`));
  const rows: TreeRow[] = [];
  const opened = new Set<string>();
  const indexes = new Map<string, PageItem>();
  for (const item of sorted) {
    if (folders.has(item.path) && !indexes.has(item.path) && isIndexOf(item, item.path)) {
      indexes.set(item.path, item);
    }
  }
  for (const item of sorted) {
    let depth = 0;
    const parts = item.path.split('/').filter((part) => part !== '').length;
    for (let level = skip; level < parts && level < DEPTH_MAX; level += 1) {
      const folder = folderOf(item.path, level);
      if (!folders.has(folder)) {
        break;
      }
      if (!opened.has(folder)) {
        opened.add(folder);
        rows.push({ kind: 'folder', path: folder, depth, pages: under(folder), index: indexes.get(folder) });
      }
      depth += 1;
    }
    if (indexes.get(item.path) !== item) {
      rows.push({ kind: 'page', path: item.path, depth, page: item });
    }
  }
  const pageRows = rows.filter((row) => row.kind === 'page').length;
  assert(pageRows + indexes.size === sorted.length, 'Every page has a row, or is its folder row');
  return rows;
}

export function pageMatches(item: PageItem, wanted: string): boolean {
  assert(wanted === wanted.trim().toLowerCase(), 'A search is trimmed and lower case');
  if (item.path.toLowerCase().includes(wanted)) {
    return true;
  }
  if (item.title !== undefined && item.title.toLowerCase().includes(wanted)) {
    return true;
  }
  const route = item.route;
  if (route === undefined) {
    return false;
  }
  return route.label.toLowerCase().includes(wanted) || route.pages.some((page) => page.path.toLowerCase().includes(wanted));
}

export function visibleRows(rows: readonly TreeRow[], closed: ReadonlySet<string>, query: string): readonly TreeRow[] {
  const wanted = query.trim().toLowerCase();
  if (wanted !== '') {
    const kept = rows.filter((row) => (row.kind === 'page' ? pageMatches(row.page, wanted) : row.pages.some((page) => pageMatches(page, wanted))));
    assert(kept.length <= rows.length, 'A search only takes rows away');
    return kept;
  }
  const hidden = (row: TreeRow): boolean => [...closed].some((folder) => row.path.startsWith(`${folder}/`));
  return rows.filter((row) => !hidden(row));
}

export type FolderState = 'in' | 'out' | 'mixed' | 'unknown';

export function folderState(pages: readonly PageItem[]): FolderState {
  const states = new Set(pages.filter((page) => page.kind === 'page').map((page) => page.listed));
  if (states.size === 0) {
    return pages.every((page) => page.listed === 'out') ? 'out' : 'unknown';
  }
  const [only = 'unknown'] = states;
  return states.size === 1 ? only : 'mixed';
}

export interface RuleChange {
  readonly add: readonly string[];
  readonly remove: readonly string[];
}

export function pageRules(rules: readonly string[], path: string): RuleChange | undefined {
  const covering = rules.filter((rule) => ruleCovers(rule, path));
  if (covering.length === 0) {
    return { add: [path], remove: [] };
  }
  return covering.every((rule) => rule === path) ? { add: [], remove: covering } : undefined;
}

export function folderRules(rules: readonly string[], folder: string, choice: 'list' | 'leave-out'): RuleChange {
  const whole = `${folder}/*`;
  const under = rules.filter((rule) => rule === whole || rule === folder || rule.startsWith(`${folder}/`));
  return choice === 'list' ? { add: [], remove: under } : { add: [whole], remove: under.filter((rule) => rule !== whole) };
}

export function coveringRule(rules: readonly string[], path: string): string | undefined {
  return rules.find((rule) => rule !== path && ruleCovers(rule, path));
}

export function otherRules(rules: readonly string[], rows: readonly TreeRow[]): readonly string[] {
  const shown = new Set(rows.flatMap((row) => (row.kind === 'folder' ? [`${row.path}/*`] : [row.path])));
  return rules.filter((rule) => !shown.has(rule));
}
