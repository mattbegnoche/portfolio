
import { toRecord } from '../../shared/core/record';

export const IMAGE_PATH_EXTENSIONS = ['avif', 'gif', 'jpeg', 'jpg', 'png', 'svg', 'webp'] as const;

const IMAGE_PATH = /^(?:https?:\/\/|\/|\.{1,2}\/)\S*\.(?:avif|gif|jpe?g|png|svg|webp)(?:[?#]\S*)?$/i;

export const IMAGE_PATH_CHARS_MAX = 2048;

export const IMAGE_METADATA_MEMBERS = ['src', 'width', 'height', 'format'] as const;

export function isImagePathText(text: string): boolean {
  if (text.length > IMAGE_PATH_CHARS_MAX) {
    return false;
  }
  return IMAGE_PATH.test(text);
}

export function isImageMetadata(value: unknown): boolean {
  const record = toRecord(value);
  if (record === undefined) {
    return false;
  }
  if (typeof record['src'] !== 'string') {
    return false;
  }
  if (typeof record['width'] !== 'number') {
    return false;
  }
  if (typeof record['height'] !== 'number') {
    return false;
  }
  return typeof record['format'] === 'string';
}
