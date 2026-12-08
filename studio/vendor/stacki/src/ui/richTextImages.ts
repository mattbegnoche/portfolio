import { assert } from '../../shared/core/assert';
import { err, ok, type Result } from '../../shared/core/result';
import type { WireAssetEntry } from '../../shared/ipc/ipcResults';
import { assetRelCandidates, assetValueFor, isExternalAsset } from './assetPath';

export const RICH_IMAGE_LIMITS = {
  altCharsMax: 1_000,
  addressCharsMax: 2_048,
  segmentsMax: 32,
} as const;

const IMAGE_FILE = /\.(png|jpe?g|gif|webp|avif|svg|ico|bmp|tiff?)$/i;

const SHOWN_SOURCE = 'data-stacki-src';
const SHOWN_STATE = 'data-stacki-image';

export type ImageRefusal = 'outside' | 'type' | 'address';

function hasControlCharacter(text: string): boolean {
  return /[\u0000-\u001f\u007f]/.test(text);
}

export function markdownImageAddress(rel: string, folder: string): Result<string, ImageRefusal> {
  assert(folder !== '', 'An image address is written for an entry that has a folder');
  if (rel.length > RICH_IMAGE_LIMITS.addressCharsMax || hasControlCharacter(rel) || rel.includes('\\')) {
    return err('address');
  }
  const segments = rel.split('/');
  const rooted = segments[0] === 'public' || segments[0] === 'src';
  const climbs = segments.some((segment) => segment === '' || segment === '.' || segment === '..');
  if (!rooted || climbs || segments.length < 2 || segments.length > RICH_IMAGE_LIMITS.segmentsMax) {
    return err('outside');
  }
  if (!IMAGE_FILE.test(rel)) {
    return err('type');
  }
  if (/[#?<>]/.test(rel)) {
    return err('address');
  }
  const address = assetValueFor(rel, folder);
  assert(!address.startsWith('src/'), 'A source file is written relative to the entry');
  return address.length > RICH_IMAGE_LIMITS.addressCharsMax ? err('address') : ok(address);
}

export function markdownImageURL(url: string): Result<string, ImageRefusal> {
  const text = url.trim();
  if (text.length > RICH_IMAGE_LIMITS.addressCharsMax || hasControlCharacter(text)) {
    return err('address');
  }
  return /^https?:\/\/[^\s<>"]+$/i.test(text) ? ok(text) : err('address');
}

export function imageAltText(input: string): string {
  const text = input.replace(/[\u0000-\u001f\u007f]+/g, ' ').slice(0, RICH_IMAGE_LIMITS.altCharsMax);
  assert(!text.includes('\n'), 'Alt text is one line');
  return text;
}

export type ImageSource =
  | { readonly kind: 'direct' }
  | { readonly kind: 'file'; readonly url: string }
  | { readonly kind: 'loading' }
  | { readonly kind: 'missing' };

export type ResolveImage = (address: string) => ImageSource;

function lookupForms(address: string): readonly string[] {
  const plain = address.replace(/^\.\/(?=[@~]\/)/, '');
  try {
    const decoded = decodeURIComponent(plain);
    return decoded === plain ? [plain] : [plain, decoded];
  } catch {
    return [plain];
  }
}

export function imageEntryOf(
  address: string,
  folder: string,
  entries: readonly WireAssetEntry[],
): Extract<WireAssetEntry, { readonly isDir: false }> | undefined {
  const candidates = lookupForms(address).flatMap((form) => assetRelCandidates(form, folder));
  for (const candidate of candidates) {
    const found = entries.find((entry) => entry.rel === candidate);
    if (found !== undefined && !found.isDir) {
      return found;
    }
  }
  return undefined;
}

export function imageResolver(
  folder: string,
  entries: readonly WireAssetEntry[],
  urlOf: (entry: Extract<WireAssetEntry, { readonly isDir: false }>) => string,
): ResolveImage {
  return (address) => {
    if (isExternalAsset(address)) {
      return { kind: 'direct' };
    }
    if (entries.length === 0) {
      return { kind: 'loading' };
    }
    const entry = imageEntryOf(address, folder, entries);
    return entry === undefined ? { kind: 'missing' } : { kind: 'file', url: urlOf(entry) };
  };
}

function put(element: Element, name: string, value: string | undefined): void {
  if (value === undefined) {
    if (element.hasAttribute(name)) {
      element.removeAttribute(name);
    }
  } else if (element.getAttribute(name) !== value) {
    element.setAttribute(name, value);
  }
}

export function writtenImageAddress(image: Element): string {
  return image.getAttribute(SHOWN_SOURCE) ?? image.getAttribute('src') ?? '';
}

export function showImage(image: Element, resolve: ResolveImage): void {
  const address = writtenImageAddress(image);
  if (address === '') {
    return;
  }
  const source = resolve(address);
  switch (source.kind) {
    case 'direct':
      put(image, 'src', address);
      put(image, SHOWN_SOURCE, undefined);
      put(image, SHOWN_STATE, undefined);
      return;
    case 'file':
      put(image, SHOWN_SOURCE, address);
      put(image, 'src', source.url);
      put(image, SHOWN_STATE, undefined);
      return;
    case 'loading':
    case 'missing':
      put(image, SHOWN_SOURCE, address);
      put(image, 'src', undefined);
      put(image, SHOWN_STATE, source.kind);
      return;
    default: {
      const exhaustive: never = source;
      return exhaustive;
    }
  }
}

export function showWrittenImage(image: Element, address: string, resolve: ResolveImage): void {
  image.setAttribute(SHOWN_SOURCE, address);
  showImage(image, resolve);
}

export function shownImagesHTML(html: string, resolve: ResolveImage, document: Document): string {
  const template = document.createElement('template');
  template.innerHTML = html;
  const images = template.content.querySelectorAll('img');
  if (images.length === 0) {
    return html;
  }
  for (const image of images) {
    showImage(image, resolve);
  }
  return template.innerHTML;
}

export function restoredImagesHTML(html: string, document: Document): string {
  if (!html.includes('data-stacki-')) {
    return html;
  }
  const template = document.createElement('template');
  template.innerHTML = html;
  for (const image of template.content.querySelectorAll(`img[${SHOWN_SOURCE}]`)) {
    image.setAttribute('src', writtenImageAddress(image));
    image.removeAttribute(SHOWN_SOURCE);
    image.removeAttribute(SHOWN_STATE);
  }
  return template.innerHTML;
}

export function imageMarkup(image: { readonly address: string; readonly alt: string }, resolve: ResolveImage, document: Document): string {
  const template = document.createElement('template');
  const element = template.content.ownerDocument.createElement('img');
  element.setAttribute('src', image.address);
  element.setAttribute('alt', imageAltText(image.alt));
  template.content.append(element);
  showImage(element, resolve);
  return template.innerHTML;
}
