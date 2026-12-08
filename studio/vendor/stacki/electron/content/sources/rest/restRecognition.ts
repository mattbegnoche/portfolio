import fs from 'node:fs';
import path from 'node:path';

import { assert } from '../../../../shared/core/assert';
import { described } from '../../../../shared/properties/i18n/messageRef';
import { cachePathOf, parseRestSnapshot, type RestCache } from '../../../../shared/properties/cmsSources/rest/restSnapshot';
import { REST_SOURCE_LIMITS } from '../../../../shared/properties/cmsSources/rest/restLimits';
import type { SourceConfig } from '../../../../shared/properties/cmsSources/sourceConfig';
import type { ContentCollection, Entry, ListResult } from '../../contentEntries';
import { recognizeCollection } from '../collectionSources';

export type RestConfig = Extract<SourceConfig, { readonly kind: 'rest-api' }>;

export function restConfigOf(projectPath: string, collection: ContentCollection): RestConfig | undefined {
  const recognized = recognizeCollection(projectPath, collection);
  return recognized.kind === 'rest-api' ? recognized.config : undefined;
}

export function restRowsOf(
  projectPath: string,
  collection: string,
  config: RestConfig,
): { readonly rows: RestCache | undefined; readonly file: string | undefined } {
  const cachePath = cachePathOf(collection);
  const cached = readSnapshotFile(projectPath, cachePath);
  if (cached !== undefined) {
    return { rows: cached, file: cachePath };
  }
  if (config.snapshot !== undefined) {
    const snapshot = readSnapshotFile(projectPath, config.snapshot);
    if (snapshot !== undefined) {
      return { rows: snapshot, file: config.snapshot };
    }
  }
  return { rows: undefined, file: undefined };
}

export function restListing(projectPath: string, collection: ContentCollection, titleOf: (data: unknown, id: string) => string): ListResult | undefined {
  const config = restConfigOf(projectPath, collection);
  if (config === undefined) {
    return undefined;
  }
  const { rows, file } = restRowsOf(projectPath, collection.name, config);
  if (rows === undefined || file === undefined) {
    const reason = described('cmsRest.table.notFetched', { collection: collection.name });
    return { entries: [], readOnly: true, reason: reason.message, reasonRef: reason.messageRef, skippedRows: 0 };
  }
  const entries: Entry[] = rows.rows.map((row) => ({ id: row.id, file, format: 'json', locator: [], data: row.data, title: titleOf(row.data, row.id) }));
  assert(entries.length <= REST_SOURCE_LIMITS.itemsMax, 'restListing: a listing stays within the item bound');
  return {
    entries,
    readOnly: true,
    shape: 'array',
    skippedRows: rows.skipped,
  };
}

function readSnapshotFile(projectPath: string, relative: string): RestCache | undefined {
  assert(path.isAbsolute(projectPath), 'readSnapshotFile: a project by its full path');
  const absolute = path.resolve(projectPath, relative);
  assert(absolute.startsWith(`${path.resolve(projectPath)}${path.sep}`), 'readSnapshotFile: a copy sits inside its project');
  try {
    if (fs.statSync(absolute).size > REST_SOURCE_LIMITS.snapshotBytesMax) {
      return undefined;
    }
    return parseRestSnapshot(fs.readFileSync(absolute, 'utf8'));
  } catch {
    return undefined;
  }
}
