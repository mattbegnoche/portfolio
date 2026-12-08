import { assert } from '../../core/assert';
import type { ImportGroup, ImportSection } from './managerTypes';

const ASSET_FILE = /\.(png|jpe?g|gif|webp|avif|svg|ico|bmp|tiff?|mp4|webm|mov|m4v|ogv|mp3|wav|m4a|aac|flac|oga|ogg|woff2?|ttf|otf|eot|pdf|zip)$/i;
const COMPONENT_FILE = /\.(astro|vue|svelte)$/i;
const TAG_COMPONENT_FILE = /\.(tsx|jsx|mdx)$/i;
const CODE_FILE = /\.(ts|tsx|js|jsx|mjs|cjs|mts|cts)$/i;
const DATA_FILE = /\.(json|jsonc|json5|ya?ml|toml|csv|tsv|txt|xml)$/i;
const CONTENT_FILE = /\.(md|mdx|markdoc|mdoc)$/i;
const STYLE_FILE = /\.(css|scss|sass|less|styl|pcss)$/i;
const SPEC_CHARS_MAX = 1024;

export function bareSpec(spec: string): string {
  assert(spec.length <= SPEC_CHARS_MAX, 'An import source stays inside its bound');
  const cut = spec.search(/[?#]/);
  return cut === -1 ? spec : spec.slice(0, cut);
}

export function isLocalSpec(spec: string): boolean {
  if (spec.startsWith('./') || spec.startsWith('../') || spec.startsWith('/')) {
    return true;
  }
  if (spec.startsWith('@/') || spec.startsWith('~/') || spec.startsWith('#')) {
    return true;
  }
  const scope = /^@([\w-]+)\//.exec(spec)?.[1];
  return scope !== undefined && PROJECT_ALIASES.has(scope.toLowerCase());
}

const PROJECT_ALIASES: ReadonlySet<string> = new Set(
  'assets blocks components config consts content data helpers hooks icons images layouts lib pages scripts sections src store styles types ui utils'.split(
    ' ',
  ),
);

export function importGroupOf(spec: string, page: { readonly drawnAsTag: boolean }): ImportGroup {
  if (spec.startsWith('astro:')) {
    return 'astro';
  }
  if (!isLocalSpec(spec)) {
    return 'package';
  }
  const path = bareSpec(spec);
  if (ASSET_FILE.test(path)) {
    return 'asset';
  }
  if (COMPONENT_FILE.test(path)) {
    return 'component';
  }
  if (TAG_COMPONENT_FILE.test(path)) {
    if (page.drawnAsTag) {
      return 'component';
    }
    return CONTENT_FILE.test(path) ? 'content' : 'code';
  }
  return localFileGroup(path);
}

function localFileGroup(path: string): ImportGroup {
  if (STYLE_FILE.test(path)) {
    return 'style';
  }
  if (DATA_FILE.test(path)) {
    return 'data';
  }
  if (CONTENT_FILE.test(path)) {
    return 'content';
  }
  assert(path.length > 0, 'A local import names a path');
  return 'code';
}

export function sectionOf(group: ImportGroup): ImportSection {
  switch (group) {
    case 'asset':
      return 'assets';
    case 'component':
      return 'components';
    case 'code':
    case 'data':
    case 'content':
    case 'style':
    case 'package':
    case 'astro':
      return 'files';
    default: {
      const exhaustive: never = group;
      return exhaustive;
    }
  }
}

export function sameFamily(spec: string, candidate: string): boolean {
  const families = [ASSET_FILE, COMPONENT_FILE, TAG_COMPONENT_FILE, DATA_FILE, CONTENT_FILE, STYLE_FILE, CODE_FILE];
  const path = bareSpec(spec);
  const family = families.find((pattern) => pattern.test(path));
  if (family === undefined) {
    return CODE_FILE.test(candidate);
  }
  return family.test(candidate);
}

export function isAssetFile(path: string): boolean {
  return ASSET_FILE.test(bareSpec(path));
}

export function isComponentFile(path: string): boolean {
  return COMPONENT_FILE.test(path) || TAG_COMPONENT_FILE.test(path);
}

export function packageNameOf(spec: string): string {
  assert(!isLocalSpec(spec), 'Only a package specifier names a package');
  const parts = spec.split('/');
  const first = parts[0] ?? '';
  return first.startsWith('@') ? `${first}/${parts[1] ?? ''}` : first;
}
