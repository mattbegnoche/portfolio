import { assert } from '../../../shared/core/assert';
import type { IntegrationView, SitemapExclude } from '../../../shared/properties/seo/seoContract';
import { SEO_LIMITS } from '../../../shared/properties/seo/seoLimits';
import { isLeftOut, listNames, ruleCovers } from '../../../shared/properties/seo/sitemap/sitemapRules';
import { folderRules, pageRules, pathOf, type FolderRow, type PageItem, type RuleChange } from './sitemapTree';

export type HideTarget =
  | { readonly kind: 'page'; readonly page: PageItem }
  | { readonly kind: 'folder'; readonly row: FolderRow }
  | { readonly kind: 'group'; readonly item: PageItem };

export type HideMode = 'hide' | 'show';

export const HIDE_BLOCKS = ['code', 'inside-hidden', 'list-pages-only', 'group-shared', 'group-root', 'entry-unwritable', 'not-allowed'] as const;
export type HideBlock = (typeof HIDE_BLOCKS)[number];

export type HideChoice =
  | {
      readonly kind: 'change';
      readonly change: RuleChange;
      readonly leaving: readonly PageItem[];
      readonly review: boolean;
    }
  | { readonly kind: 'blocked'; readonly reason: HideBlock };

const blocked = (reason: HideBlock): HideChoice => ({ kind: 'blocked', reason });

export function groupFolder(routePath: string): string | undefined {
  const parts = routePath.split('/').filter((part) => part !== '');
  const last = parts.at(-1);
  if (last === undefined || !/^\[[^\]]+\]$/.test(last)) {
    return undefined;
  }
  const folder = parts.slice(0, -1);
  if (folder.some((part) => part.includes('['))) {
    return undefined;
  }
  return folder.length === 0 ? '' : `/${folder.join('/')}`;
}

export function groupRule(item: PageItem, items: readonly PageItem[]): { readonly folder: string } | { readonly blocked: HideBlock } {
  assert(item.kind === 'dynamic', 'A content group is a file that makes many pages');
  const folder = groupFolder(item.path);
  if (folder === undefined || folder === '') {
    return { blocked: 'group-root' };
  }
  const others = items.filter((other) => other !== item && (other.path === folder || other.path.startsWith(`${folder}/`)));
  return others.length === 0 ? { folder } : { blocked: 'group-shared' };
}

export function groupHidden(rules: readonly string[], item: PageItem): boolean {
  const folder = groupFolder(item.path);
  if (folder === undefined || folder === '') {
    return false;
  }
  return rules.some((rule) => rule.endsWith('/*') && ruleCovers(rule, `${folder}/[page]`));
}

function rulesChoice(
  view: Pick<IntegrationView, 'rules' | 'exclude'>,
  target: HideTarget,
  input: { readonly mode: HideMode; readonly items: readonly PageItem[] },
): HideChoice {
  const review = view.exclude === 'connectable';
  const rules = view.exclude === 'connectable' ? [] : view.rules;
  const { mode } = input;
  switch (target.kind) {
    case 'page': {
      const change = pageRules(rules, target.page.path);
      if (change === undefined) {
        return blocked('inside-hidden');
      }
      return { kind: 'change', change, leaving: mode === 'hide' ? [target.page] : [], review };
    }
    case 'folder':
      return {
        kind: 'change',
        change: folderRules(rules, target.row.path, mode === 'hide' ? 'leave-out' : 'list'),
        leaving: mode === 'hide' ? target.row.pages : [],
        review,
      };
    case 'group': {
      const found = groupRule(target.item, input.items);
      if ('blocked' in found) {
        return blocked(found.blocked);
      }
      return {
        kind: 'change',
        change: folderRules(rules, found.folder, mode === 'hide' ? 'leave-out' : 'list'),
        leaving: mode === 'hide' ? (target.item.route?.pages ?? []) : [],
        review,
      };
    }
    default: {
      const exhaustive: never = target;
      return exhaustive;
    }
  }
}

function listChoice(rules: readonly string[], target: HideTarget, mode: HideMode): HideChoice {
  if (target.kind !== 'page') {
    return blocked('list-pages-only');
  }
  const path = target.page.path;
  if (mode === 'hide') {
    return { kind: 'change', change: { add: [path], remove: [] }, leaving: [target.page], review: true };
  }
  const naming = rules.filter((entry) => listNames(entry, path));
  if (naming.length === 0 || naming.some((entry) => !entry.startsWith('/') || /[\s*?#\\]/.test(entry))) {
    return blocked('entry-unwritable');
  }
  return { kind: 'change', change: { add: [], remove: naming }, leaving: [], review: true };
}

export function hideChoice(
  view: Pick<IntegrationView, 'rules' | 'exclude'>,
  target: HideTarget,
  input: { readonly mode: HideMode; readonly items: readonly PageItem[]; readonly canCode: boolean },
): HideChoice {
  assert(view.rules.length <= SEO_LIMITS.rulesMax, 'Rules are bounded');
  const exclude: SitemapExclude = view.exclude;
  switch (exclude) {
    case 'ready':
      return rulesChoice(view, target, input);
    case 'connectable':
      return input.canCode ? rulesChoice(view, target, input) : blocked('not-allowed');
    case 'list':
      return input.canCode ? listChoice(view.rules, target, input.mode) : blocked('not-allowed');
    case 'custom':
      return blocked('code');
    default: {
      const exhaustive: never = exclude;
      return exhaustive;
    }
  }
}

export function rulesAfter(rules: readonly string[], change: RuleChange): readonly string[] {
  const gone = new Set(change.remove);
  const kept = rules.filter((rule) => !gone.has(rule));
  const next = [...kept, ...change.add.filter((rule, index, all) => !kept.includes(rule) && all.indexOf(rule) === index)];
  assert(next.length <= kept.length + change.add.length, 'A change adds at most its own rules');
  return next;
}

export function viewAfter(view: IntegrationView, change: RuleChange): IntegrationView {
  if (view.exclude === 'custom') {
    return view;
  }
  const rules = rulesAfter(view.exclude === 'connectable' ? [] : view.rules, change);
  const hides = (path: string): boolean => (view.exclude === 'list' ? rules.some((entry) => listNames(entry, path)) : isLeftOut(rules, path));
  const preview = view.preview.map((row) => (row.from === 'dynamic' ? row : { ...row, state: hides(pathOf(row.url)) ? ('out' as const) : ('in' as const) }));
  assert(preview.length === view.preview.length, 'A change keeps every row');
  return { ...view, exclude: view.exclude === 'connectable' ? 'ready' : view.exclude, rules, preview };
}
