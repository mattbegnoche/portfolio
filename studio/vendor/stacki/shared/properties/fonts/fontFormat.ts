import { assert } from '../../core/assert';

export const FONT_FORMATS = ['woff2', 'woff', 'ttf', 'otf'] as const;
export type FontFormat = (typeof FONT_FORMATS)[number];

export type FontSniff = { readonly kind: 'font'; readonly format: FontFormat } | { readonly kind: 'collection' } | { readonly kind: 'unknown' };

function tagOf(bytes: Uint8Array): string {
  assert(bytes.length >= 4, 'A tag is four bytes');
  return String.fromCharCode(bytes[0] ?? 0, bytes[1] ?? 0, bytes[2] ?? 0, bytes[3] ?? 0);
}

export function sniffFontFormat(bytes: Uint8Array): FontSniff {
  if (bytes.length < 12) {
    return { kind: 'unknown' };
  }
  const tag = tagOf(bytes);
  switch (tag) {
    case 'wOF2':
      return { kind: 'font', format: 'woff2' };
    case 'wOFF':
      return { kind: 'font', format: 'woff' };
    case 'OTTO':
      return { kind: 'font', format: 'otf' };
    case 'true':
      return { kind: 'font', format: 'ttf' };
    case 'ttcf':
      return { kind: 'collection' };
    default:
      return tag === '\u0000\u0001\u0000\u0000' ? { kind: 'font', format: 'ttf' } : { kind: 'unknown' };
  }
}

export function formatOfName(name: string): FontFormat | 'collection' | undefined {
  const extension = /\.([A-Za-z0-9]+)$/.exec(name)?.[1]?.toLowerCase();
  switch (extension) {
    case 'woff2':
      return 'woff2';
    case 'woff':
      return 'woff';
    case 'ttf':
      return 'ttf';
    case 'otf':
      return 'otf';
    case 'ttc':
    case 'otc':
      return 'collection';
    case undefined:
      return undefined;
    default:
      return undefined;
  }
}

export function formatsAgree(named: FontFormat, found: FontFormat): boolean {
  if (named === found) {
    return true;
  }
  const sfnt: ReadonlySet<FontFormat> = new Set(['ttf', 'otf']);
  return sfnt.has(named) && sfnt.has(found);
}
