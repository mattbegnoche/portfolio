/// <reference lib="dom" />
import { assert } from '../core/assert';
import { PASTE_IMPORT_LIMITS, base64CharsFor, type PasteImportImage, type PasteImportSource } from '../properties/pasteImport';
import type { PendingPasteImage } from '../page/paste/pasteWrite';

export interface PreparedImages {
  readonly images: readonly PasteImportImage[];
  readonly refused: readonly string[];
  readonly next: number;
}

export async function preparePastedImages(pending: readonly PendingPasteImage[], files: readonly File[], from: number): Promise<PreparedImages> {
  assert(from >= 0, 'Paste: a batch starts inside the images');
  assert(from < pending.length, 'Paste: a batch starts before the last image');
  assert(PASTE_IMPORT_LIMITS.imageBytesMax <= PASTE_IMPORT_LIMITS.totalBytesMax, 'Paste: one image fits a batch');
  const images: PasteImportImage[] = [];
  const refused: string[] = [];
  let characters = 0;
  let next = from;
  for (; next < pending.length && images.length < PASTE_IMPORT_LIMITS.imagesMax; next += 1) {
    const entry = pending[next];
    assert(entry !== undefined, 'Paste: an image exists at its index');
    const source = await importSource(entry.image.source, files);
    if (source === undefined) {
      refused.push(entry.token);
      continue;
    }
    const size = source.kind === 'bytes' ? source.base64.length : 0;
    assert(size <= base64CharsFor(PASTE_IMPORT_LIMITS.imageBytesMax), 'Paste: no image sent is over the bound the host parses');
    if (characters + size > base64CharsFor(PASTE_IMPORT_LIMITS.totalBytesMax)) {
      break;
    }
    characters += size;
    images.push({ token: entry.token, name: suggestedName(entry.image.alt, source), source });
  }
  assert(next > from, 'Paste: every batch takes at least one image');
  assert(images.length + refused.length === next - from, 'Paste: every image of the batch is sent or refused');
  assert(images.length <= PASTE_IMPORT_LIMITS.imagesMax, 'Paste: a batch holds no more images than the host takes');
  assert(characters <= base64CharsFor(PASTE_IMPORT_LIMITS.totalBytesMax), 'Paste: the images sent are within their bound together');
  assert(new Set(images.map((image) => image.token)).size === images.length, 'Paste: a token names one image');
  return { images, refused, next };
}

async function importSource(source: PendingPasteImage['image']['source'], files: readonly File[]): Promise<PasteImportSource | undefined> {
  const charsMax = base64CharsFor(PASTE_IMPORT_LIMITS.imageBytesMax);
  switch (source.kind) {
    case 'data':
      return source.base64.length > 0 && source.base64.length <= charsMax && /^[A-Za-z0-9+/]+={0,2}$/.test(source.base64)
        ? { kind: 'bytes', base64: source.base64 }
        : undefined;
    case 'file': {
      const file = files[source.index];
      if (file === undefined || file.size === 0 || file.size > PASTE_IMPORT_LIMITS.imageBytesMax) {
        return undefined;
      }
      try {
        return { kind: 'bytes', base64: base64Of(new Uint8Array(await file.arrayBuffer())) };
      } catch {
        return undefined;
      }
    }
    case 'remote':
      return source.url.length <= PASTE_IMPORT_LIMITS.urlCharsMax && /^https:\/\//i.test(source.url) ? { kind: 'url', url: source.url } : undefined;
    case 'address':
    case 'refused':
      return undefined;
    default: {
      const exhaustive: never = source;
      return exhaustive;
    }
  }
}

function base64Of(bytes: Uint8Array): string {
  let binary = '';
  for (let start = 0; start < bytes.length; start += 32_768) {
    binary += String.fromCharCode(...bytes.subarray(start, start + 32_768));
  }
  const encoded = btoa(binary);
  assert(encoded.length === base64CharsFor(bytes.length), 'Paste: every byte of a file is encoded');
  return encoded;
}

function suggestedName(alt: string, source: PasteImportSource): string {
  if (alt.trim() !== '') {
    return alt.trim().slice(0, PASTE_IMPORT_LIMITS.nameCharsMax);
  }
  if (source.kind !== 'url') {
    return '';
  }
  const last = source.url.split(/[?#]/)[0]?.split('/').pop() ?? '';
  const named = /^([\w%. -]{1,80})\.(?:png|jpe?g|gif|webp|avif)$/i.exec(last)?.[1];
  const name = named ?? '';
  assert(name.length <= PASTE_IMPORT_LIMITS.nameCharsMax, 'Paste: a suggested name is within the bound the host parses');
  return name;
}
