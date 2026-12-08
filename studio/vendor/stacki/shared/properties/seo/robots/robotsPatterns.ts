import { assert } from '../../../core/assert';
import { err, ok, type Result } from '../../../core/result';
import { SEO_LIMITS } from '../seoLimits';
import { pathMatches } from './robotsAccess';

export const RULE_PATTERNS = ['folder', 'starts', 'ends', 'contains', 'exact'] as const;
export type RulePattern = (typeof RULE_PATTERNS)[number];

export type RuleShape =
  { readonly kind: 'pattern'; readonly pattern: RulePattern; readonly text: string } | { readonly kind: 'site' } | { readonly kind: 'custom' };

export type PatternRefusal = 'empty' | 'marks' | 'long' | 'space';

const MARKS = /[*$]/;
const BREAKS = /[\s#]/;

function slashed(text: string): string {
  return text.startsWith('/') ? text : `/${text}`;
}

export function patternPath(pattern: RulePattern, typed: string): Result<string, PatternRefusal> {
  const text = typed.trim();
  if (text.length === 0) {
    return err('empty');
  }
  if (MARKS.test(text)) {
    return err('marks');
  }
  if (BREAKS.test(text)) {
    return err('space');
  }
  let path: string;
  switch (pattern) {
    case 'folder': {
      const inner = text.replace(/^\/+/, '').replace(/\/+$/, '');
      if (inner.length === 0) {
        return err('empty');
      }
      path = `/${inner}/`;
      break;
    }
    case 'starts':
      path = slashed(text);
      break;
    case 'ends':
      path = `/*${text}$`;
      break;
    case 'contains':
      path = `/*${text}`;
      break;
    case 'exact':
      path = `${slashed(text)}$`;
      break;
    default: {
      const exhaustive: never = pattern;
      return exhaustive;
    }
  }
  if (path.length > SEO_LIMITS.pathCharsMax) {
    return err('long');
  }
  assert(path.startsWith('/'), 'patternPath: a path starts with a slash');
  assert(validPattern(path), 'patternPath: a built path keeps the grammar');
  return ok(path);
}

export function validPattern(path: string): boolean {
  if (!path.startsWith('/')) {
    return false;
  }
  if (path.length > SEO_LIMITS.pathCharsMax) {
    return false;
  }
  if (BREAKS.test(path)) {
    return false;
  }
  const dollar = path.indexOf('$');
  return dollar < 0 || dollar === path.length - 1;
}

export function shapeOf(path: string): RuleShape {
  if (path === '/' || path === '/*') {
    return { kind: 'site' };
  }
  const ends = /^\/\*([^*$]+)\$$/.exec(path);
  if (ends?.[1] !== undefined) {
    return { kind: 'pattern', pattern: 'ends', text: ends[1] };
  }
  const contains = /^\/\*([^*$]+)$/.exec(path);
  if (contains?.[1] !== undefined) {
    return { kind: 'pattern', pattern: 'contains', text: contains[1] };
  }
  const exact = /^(\/[^*$]*)\$$/.exec(path);
  if (exact?.[1] !== undefined) {
    return { kind: 'pattern', pattern: 'exact', text: exact[1] };
  }
  if (/^\/[^*$]+\/$/.test(path)) {
    return { kind: 'pattern', pattern: 'folder', text: path };
  }
  if (/^\/[^*$]+$/.test(path)) {
    return { kind: 'pattern', pattern: 'starts', text: path };
  }
  return { kind: 'custom' };
}

export function pagesMatching(path: string, pages: readonly string[], shownMax: number): { readonly count: number; readonly shown: readonly string[] } {
  assert(Number.isSafeInteger(shownMax), 'pagesMatching: a whole number shown');
  assert(shownMax >= 0, 'pagesMatching: a count shown is never negative');
  const shown: string[] = [];
  let count = 0;
  if (path.length === 0) {
    return { count, shown };
  }
  for (const page of pages.slice(0, SEO_LIMITS.pagesMax)) {
    if (page.startsWith('/') && pathMatches(path, page)) {
      count += 1;
      if (shown.length < shownMax) {
        shown.push(page);
      }
    }
  }
  return { count, shown };
}

export function groupBase(rules: readonly { readonly kind: 'allow' | 'disallow'; readonly path: string }[]): 'allow' | 'disallow' {
  const whole = rules.filter((rule) => rule.path === '/' || rule.path === '/*');
  return whole.length > 0 && whole.every((rule) => rule.kind === 'disallow') ? 'disallow' : 'allow';
}

export function defaultRuleKind(base: 'allow' | 'disallow'): 'allow' | 'disallow' {
  return base === 'allow' ? 'disallow' : 'allow';
}
