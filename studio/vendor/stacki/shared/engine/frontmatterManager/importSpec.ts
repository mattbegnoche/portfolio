import { assert } from '../../core/assert';
import { bareSpec, isLocalSpec } from './importGroup';

export type ImportStyle = { readonly kind: 'alias'; readonly prefix: string; readonly folder: string } | { readonly kind: 'relative' };

const DEFAULT_ALIAS: ImportStyle = { kind: 'alias', prefix: '@/', folder: 'src/' };

export function styleOf(spec: string, resolved: string | undefined): ImportStyle | undefined {
  if (!isLocalSpec(spec)) {
    return undefined;
  }
  const path = bareSpec(spec);
  if (path.startsWith('./') || path.startsWith('../')) {
    return { kind: 'relative' };
  }
  const slash = path.indexOf('/');
  if (slash <= 0) {
    return undefined;
  }
  const prefix = path.slice(0, slash + 1);
  const rest = path.slice(slash + 1);
  if (resolved !== undefined && resolved.endsWith(rest) && resolved.length > rest.length) {
    return { kind: 'alias', prefix, folder: resolved.slice(0, resolved.length - rest.length) };
  }
  return prefix === '@/' || prefix === '~/' ? { kind: 'alias', prefix, folder: 'src/' } : undefined;
}

export function pageStyle(specs: readonly string[]): ImportStyle {
  let relative = 0;
  let alias: ImportStyle | undefined;
  let aliased = 0;
  for (const spec of specs) {
    const style = styleOf(spec, undefined);
    if (style?.kind === 'relative') {
      relative += 1;
    } else if (style?.kind === 'alias') {
      aliased += 1;
      alias = alias ?? style;
    }
  }
  if (relative > aliased) {
    return { kind: 'relative' };
  }
  return alias ?? DEFAULT_ALIAS;
}

export function specFor(target: string, page: string, style: ImportStyle): string {
  assert(!target.startsWith('/'), 'A target is named from the project root');
  assert(!page.startsWith('/'), 'A page is named from the project root');
  if (style.kind === 'alias' && target.startsWith(style.folder)) {
    return style.prefix + target.slice(style.folder.length);
  }
  return relativeSpec(target, page);
}

function relativeSpec(target: string, page: string): string {
  const from = page.split('/').slice(0, -1);
  const to = target.split('/');
  let shared = 0;
  while (shared < from.length && shared < to.length - 1 && from[shared] === to[shared]) {
    shared++;
  }
  const up = from.length - shared;
  const rest = to.slice(shared).join('/');
  return up === 0 ? `./${rest}` : `${'../'.repeat(up)}${rest}`;
}

export function targetOf(spec: string, page: string): string | undefined {
  const path = bareSpec(spec);
  let joined: string;
  if (path.startsWith('./') || path.startsWith('../')) {
    joined = [...page.split('/').slice(0, -1), ...path.split('/')].join('/');
  } else if (path.startsWith('@/') || path.startsWith('~/')) {
    joined = `src/${path.slice(2)}`;
  } else {
    return undefined;
  }
  const parts: string[] = [];
  for (const part of joined.split('/')) {
    if (part === '..') {
      if (parts.pop() === undefined) {
        return undefined;
      }
    } else if (part !== '.' && part !== '') {
      parts.push(part);
    }
  }
  return parts.join('/');
}
