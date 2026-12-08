import { assert } from '../../core/assert';
import { comparable, matchAddress } from './redirectMatch';

export { comparable } from './redirectMatch';

export const REDIRECT_PROBLEM_CODES = ['loop', 'chain', 'duplicate', 'page-hidden', 'no-page', 'slash', 'case'] as const;
export type RedirectProblemCode = (typeof REDIRECT_PROBLEM_CODES)[number];

export interface RedirectProblem {
  readonly index: number;
  readonly code: RedirectProblemCode;
  readonly detail: string;
}

export interface CheckedRule {
  readonly from: string;
  readonly to: string;
}

export interface RedirectContext {
  readonly pages: readonly string[];
  readonly routes: readonly string[];
  readonly trailingSlash: 'always' | 'never' | 'ignore';
  readonly winner: 'first' | 'last';
}

function hasPattern(address: string): boolean {
  return /[*:[\]]/.test(address);
}

function internal(address: string): boolean {
  return address.startsWith('/') && !address.startsWith('//');
}

type Walk = { readonly kind: 'loop' } | { readonly kind: 'ends'; readonly end: string };

function walks(rules: readonly CheckedRule[], targets: ReadonlyMap<string, number>): readonly Walk[] {
  const done: (Walk | undefined)[] = rules.map(() => undefined);
  const onPath = new Set<number>();
  const nextOf = (index: number): number | undefined => {
    const to = rules[index]?.to ?? '';
    return internal(to) ? targets.get(comparable(to)) : undefined;
  };
  for (const [first] of rules.entries()) {
    const path: number[] = [];
    let current: number | undefined = first;
    let found: Walk | undefined;
    while (current !== undefined && found === undefined) {
      const known: Walk | undefined = done[current];
      if (known !== undefined) {
        found = known;
      } else if (onPath.has(current)) {
        found = { kind: 'loop' };
      } else {
        onPath.add(current);
        path.push(current);
        assert(path.length <= rules.length, 'A walk visits each rule at most once');
        current = nextOf(current);
      }
    }
    const answer: Walk = found ?? { kind: 'ends', end: rules[path[path.length - 1] ?? first]?.to ?? '' };
    for (let step = path.length - 1; step >= 0; step -= 1) {
      const index = path[step];
      assert(index !== undefined, 'A path step names a rule');
      done[index] = answer;
      onPath.delete(index);
    }
  }
  return done.map((walk) => {
    assert(walk !== undefined, 'Every rule was walked');
    return walk;
  });
}

function madeByRoute(address: string, routes: readonly string[]): boolean {
  return routes.some((route) => matchAddress(route, address) !== undefined);
}

export function checkRedirects(rules: readonly CheckedRule[], context: RedirectContext): readonly RedirectProblem[] {
  const problems: RedirectProblem[] = [];
  const targets = new Map<string, number>();
  const order = context.winner === 'first' ? rules.map((_, index) => index) : rules.map((_, index) => rules.length - 1 - index);
  for (const index of order) {
    const rule = rules[index];
    assert(rule !== undefined, 'An index from the list names a rule');
    const key = comparable(rule.from);
    const winner = targets.get(key);
    if (winner === undefined) {
      targets.set(key, index);
    } else {
      problems.push({ index, code: 'duplicate', detail: rules[winner]?.from ?? '' });
    }
  }
  const pages = new Set(context.pages.map(comparable));
  const walked = walks(rules, targets);
  for (const [index, rule] of rules.entries()) {
    const from = comparable(rule.from);
    const to = internal(rule.to) ? comparable(rule.to) : undefined;
    const walk = walked[index];
    assert(walk !== undefined, 'Every rule was walked');
    if (walk.kind === 'loop') {
      problems.push({ index, code: 'loop', detail: rule.to });
    } else if (to !== undefined && targets.has(to)) {
      problems.push({ index, code: 'chain', detail: walk.end });
    }
    if (pages.has(from)) {
      problems.push({ index, code: 'page-hidden', detail: rule.from });
    }
    if (to !== undefined && pages.size > 0 && !hasPattern(rule.to) && !pages.has(to) && !targets.has(to) && !madeByRoute(rule.to, context.routes)) {
      problems.push({ index, code: 'no-page', detail: rule.to });
    }
    const slashed = rule.from.length > 1 && rule.from.replace(/[?#].*$/, '').endsWith('/');
    if (!hasPattern(rule.from) && rule.from !== '/') {
      if (context.trailingSlash === 'always' && !slashed) {
        problems.push({ index, code: 'slash', detail: `${rule.from}/` });
      } else if (context.trailingSlash === 'never' && slashed) {
        problems.push({ index, code: 'slash', detail: from });
      }
    }
    if (/[A-Z]/.test(rule.from.replace(/[?#].*$/, ''))) {
      problems.push({ index, code: 'case', detail: rule.from.toLowerCase() });
    }
  }
  return problems;
}
