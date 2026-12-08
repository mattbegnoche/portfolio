import { assert } from '../../../shared/core/assert';
import {
  PASTE_IMPORT_LIMITS,
  pasteImageNames,
  pasteImageStem,
  type PasteImageUse,
  type PasteImportImage,
  type PasteImportResult,
} from '../../../shared/properties/pasteImport';
import { folderHolding } from '../../../shared/properties/projectFolders';
import { SAFE_FETCH_LIMITS, type SafeFetch } from '../safeFetch/safeFetch';
import { fetchRemoteImage } from './remoteImage';
import { rasterKind } from './rasterImage';

export const PASTE_STORE_LIMITS = {
  batchTimeoutMs: 45_000,
  fetchesAtOnceMax: 4,
} as const satisfies Record<string, number>;

function folderFor(use: PasteImageUse, assetFolders: readonly string[]): string | undefined {
  const preferred = use === 'optimized' ? 'src/assets' : 'public';
  if (folderHolding(assetFolders, `${preferred}/image.png`) !== undefined) {
    return preferred;
  }
  const root = use === 'optimized' ? 'src' : 'public';
  return assetFolders.find((folder) => folder === root || folder.startsWith(`${root}/`));
}

async function fetchWithin(url: string, fetch: SafeFetch, remainingBytes: number, batchEndMs: number): Promise<Buffer | undefined> {
  const bytesMax = Math.min(PASTE_IMPORT_LIMITS.imageBytesMax, SAFE_FETCH_LIMITS.bodyBytesMax, remainingBytes);
  const timeoutMs = Math.min(SAFE_FETCH_LIMITS.totalTimeoutMs, batchEndMs - Date.now());
  if (bytesMax > 0) {
    if (timeoutMs >= SAFE_FETCH_LIMITS.totalTimeoutMsMin) {
      return fetchRemoteImage(url, { fetch, bytesMax, timeoutMs });
    }
    return undefined;
  }
  return undefined;
}

export function pasteImageFolder(use: PasteImageUse, assetFolders: readonly string[]): string | undefined {
  return folderFor(use, assetFolders) ?? (use === 'optimized' ? folderFor('served', assetFolders) : undefined);
}

export interface PasteImageStore {
  readonly save: (names: Iterable<string>, bytes: Buffer) => Promise<string>;
}

export async function importPasteImages(
  images: readonly PasteImportImage[],
  host: { readonly store: PasteImageStore; readonly fetch: SafeFetch; readonly report: (problem: string) => void },
): Promise<readonly PasteImportResult[]> {
  assert(images.length <= PASTE_IMPORT_LIMITS.imagesMax, 'A paste holds a bounded number of images');
  assert(PASTE_STORE_LIMITS.fetchesAtOnceMax <= SAFE_FETCH_LIMITS.inFlightPerHostMax, 'A paste fetches within safeFetch’s slots');
  const batchEndMs = Date.now() + PASTE_STORE_LIMITS.batchTimeoutMs;
  let remaining: number = PASTE_IMPORT_LIMITS.totalBytesMax;
  const fetched: (Buffer | undefined)[] = [];
  let next = 0;
  const worker = async () => {
    for (let index = next++; index < images.length; index = next++) {
      const source = images[index]?.source;
      assert(source !== undefined, 'An image has its source');
      const bytes = source.kind === 'bytes' ? Buffer.from(source.base64, 'base64') : await fetchWithin(source.url, host.fetch, remaining, batchEndMs);
      if (bytes !== undefined && bytes.length <= Math.min(PASTE_IMPORT_LIMITS.imageBytesMax, remaining)) {
        remaining -= bytes.length;
        fetched[index] = bytes;
      }
    }
  };
  await Promise.all(Array.from({ length: PASTE_STORE_LIMITS.fetchesAtOnceMax }, worker));
  const results: PasteImportResult[] = [];
  const saved: { readonly bytes: Buffer; readonly path: string }[] = [];
  for (const [index, image] of images.entries()) {
    const bytes = fetched[index];
    const kind = bytes === undefined ? undefined : rasterKind(bytes);
    let path: string | undefined;
    if (bytes !== undefined && kind !== undefined) {
      path = saved.find((file) => file.bytes.equals(bytes))?.path;
      if (path === undefined) {
        try {
          path = await host.store.save(pasteImageNames(pasteImageStem(image.name), kind), bytes);
          saved.push({ bytes, path });
        } catch (error: unknown) {
          host.report(String(error));
        }
      }
    }
    results.push({ token: image.token, path });
  }
  assert(results.length === images.length, 'Every image has an answer');
  return results;
}
