
import { assert } from '../core/assert';

export const IMAGE_FILE = /\.(png|jpe?g|webp|avif|gif|svg|tiff?)$/i;
export const VIDEO_FILE = /\.(mp4|webm|mov|m4v|ogv)$/i;

export function renderedAssetPath(address: string): string {
  const path = address.split(/[?#]/)[0] ?? '';
  if (!IMAGE_FILE.test(path) && !VIDEO_FILE.test(path)) {
    return address;
  }
  if (path.startsWith('/src/')) {
    return path;
  }
  const at = path.startsWith('/@fs/') ? path.lastIndexOf('/src/') : -1;
  const written = at < 0 ? address : path.slice(at);
  assert(written === address || written.startsWith('/src/'), 'An address is left as it is or read back as a source file');
  return written;
}
