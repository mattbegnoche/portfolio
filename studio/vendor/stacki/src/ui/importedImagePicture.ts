
import { assert } from '../../shared/core/assert';
import type { WireAssetEntry } from '../../shared/ipc/ipcResults';

export const IMPORT_PICTURE_BYTES_MAX = 4 * 1024 * 1024;

export const IMPORT_PICTURE_ROWS_MAX = 24;

export const IMPORT_PICTURE_EXTENSION = /\.(?:png|jpe?g|gif|webp|avif|svg|bmp)$/i;

export type FileEntry = Extract<WireAssetEntry, { readonly isDir: false }>;

export function importPictureKey(entry: FileEntry): string {
  return `${entry.abs}\u0000${entry.size}\u0000${entry.modifiedMs ?? ''}`;
}

export function pictureEntryOf(entries: readonly WireAssetEntry[] | undefined, rel: string | undefined): FileEntry | undefined {
  if (entries === undefined || rel === undefined || rel === '') {
    return undefined;
  }
  const found = entries.find((entry) => entry.rel === rel);
  if (found === undefined || found.isDir) {
    return undefined;
  }
  if (!IMPORT_PICTURE_EXTENSION.test(found.name)) {
    return undefined;
  }
  if (found.size > IMPORT_PICTURE_BYTES_MAX) {
    return undefined;
  }
  assert(found.size >= 0, 'pictureEntryOf: a file has a size');
  return found;
}

export function rowMayDrawPicture(index: number): boolean {
  assert(Number.isSafeInteger(index), 'rowMayDrawPicture: an index is a whole number');
  return index >= 0 && index < IMPORT_PICTURE_ROWS_MAX;
}
