import fs from 'node:fs';
import path from 'node:path';

import { assert } from '../../../shared/core/assert';
import { kindAccess, type CollectionSource, COLLECTION_SOURCE_LIMITS } from '../../../shared/properties/cmsSources/collectionSource';
import { hasSourceMarker, LOADER_RECOGNITION_LIMITS, recognizeLoader, type RecognizedSource } from '../../../shared/properties/cmsSources/loaderRecognition';
import type { GeneratedSourceKind } from '../../../shared/properties/cmsSources/sourceKinds';
import { csvFieldKeyOf } from '../../../shared/properties/dataSources/csv/csvFieldKeys';
import { cmsSourcePath } from '../../lib/contentPaths';
import type { ContentCollection, ListResult } from '../contentEntries';
import { checkBuild, type ParserRunner } from './buildCheck';
import { webSourceInfoOf } from './webRefresh';

export function recognizeCollection(projectPath: string, collection: ContentCollection): RecognizedSource {
  assert(path.isAbsolute(projectPath), 'A collection is recognised in a project by its full path');
  return recognizeLoader(collection.loader, (relative, kind) => markerIn(projectPath, relative, kind));
}

export function collectionSourceOf(projectPath: string, collection: ContentCollection, listed: ListResult): CollectionSource | undefined {
  const recognized = recognizeCollection(projectPath, collection);
  if (recognized.kind === 'unlisted') {
    return undefined;
  }
  const skippedRows = Math.min(listed.skippedRows ?? 0, COLLECTION_SOURCE_LIMITS.rowsCountMax);
  if (listed.buildCheck === 'threw') {
    const detail = (listed.failure ?? '').slice(0, COLLECTION_SOURCE_LIMITS.detailCharsMax);
    return { kind: recognized.kind, access: { kind: 'read', reason: 'parser-failed', detail }, skippedRows };
  }
  const access = kindAccess(recognized.kind);
  const address = recognized.kind === 'csv-file' ? { addressField: csvFieldKeyOf(recognized.config.idColumn) } : {};
  const info = webSourceInfoOf(projectPath, collection.name, recognized);
  const web = info === undefined ? {} : { web: info };
  if (access.kind === 'edit' && listed.readOnly) {
    return { kind: recognized.kind, access: { kind: 'read', reason: 'differs-from-build' }, skippedRows, ...address };
  }
  return { kind: recognized.kind, access, skippedRows, ...address, ...web };
}

export function isListedSource(projectPath: string, collection: ContentCollection): boolean {
  return recognizeCollection(projectPath, collection).kind !== 'unlisted';
}

export async function withBuildChecks(
  projectPath: string,
  collections: readonly ContentCollection[],
  run: ParserRunner | undefined,
): Promise<readonly ContentCollection[]> {
  if (run === undefined) {
    return collections;
  }
  const checked: ContentCollection[] = [];
  for (const collection of collections) {
    const loader = collection.loader;
    if (loader?.kind === 'file' && loader.parser === true && typeof loader.file === 'string') {
      const absolute = cmsSourcePath(projectPath, loader.file.replace(/^\.\//, ''));
      const build = await checkBuild(run, { collection: collection.name, projectPath, absolute });
      checked.push({ ...collection, build });
    } else {
      checked.push(collection);
    }
  }
  assert(checked.length === collections.length, 'Every collection is kept through the build check');
  return checked;
}

function markerIn(projectPath: string, relative: string, kind: GeneratedSourceKind): boolean {
  const absolute = path.join(projectPath, relative);
  assert(absolute.startsWith(projectPath), 'A loader file sits inside its project');
  let handle: number | undefined;
  try {
    handle = fs.openSync(absolute, 'r');
    const buffer = Buffer.alloc(LOADER_RECOGNITION_LIMITS.markerCharsMax);
    const read = fs.readSync(handle, buffer, 0, buffer.length, 0);
    return hasSourceMarker(buffer.subarray(0, read).toString('utf8'), kind);
  } catch {
    return false;
  } finally {
    if (handle !== undefined) {
      fs.closeSync(handle);
    }
  }
}
