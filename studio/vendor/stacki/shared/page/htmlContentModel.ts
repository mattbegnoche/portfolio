import { assert } from '../core/assert';

export type HtmlContentModel = 'inline' | 'block';

export const PHRASING_HOSTS: ReadonlySet<string> = new Set([
  'abbr',
  'b',
  'bdi',
  'bdo',
  'button',
  'cite',
  'code',
  'data',
  'dfn',
  'em',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'i',
  'kbd',
  'label',
  'legend',
  'mark',
  'meter',
  'option',
  'output',
  'p',
  'pre',
  'progress',
  'q',
  'rp',
  'rt',
  'ruby',
  's',
  'samp',
  'small',
  'span',
  'strong',
  'sub',
  'summary',
  'sup',
  'textarea',
  'time',
  'title',
  'u',
  'var',
]);

export const HOST_ANCESTRY_MAX = 256;

export const INLINE_HTML_PROPS_MAX = 8;

export function hostContentModel(ancestry: readonly string[]): HtmlContentModel {
  assert(ancestry.length <= HOST_ANCESTRY_MAX, 'hostContentModel: the ancestry is bounded');
  for (const tag of ancestry) {
    assert(tag.length > 0, 'hostContentModel: every host has a tag name');
    if (PHRASING_HOSTS.has(tag)) {
      return 'inline';
    }
  }
  return 'block';
}

export function combinedContentModel(models: readonly HtmlContentModel[]): HtmlContentModel {
  assert(models.length <= HOST_ANCESTRY_MAX, 'combinedContentModel: the uses are bounded');
  return models.includes('inline') ? 'inline' : 'block';
}
