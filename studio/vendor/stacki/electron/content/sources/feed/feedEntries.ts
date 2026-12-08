import fs from 'node:fs';
import path from 'node:path';

import { assert } from '../../../../shared/core/assert';
import { parseSourceConfig, type SourceConfig } from '../../../../shared/properties/cmsSources/sourceConfig';
import { SOURCE_LOADER_NAMES } from '../../../../shared/properties/cmsSources/sourceKinds';
import { feedItemData } from '../../../../shared/properties/dataSources/feed/feedRead';
import type { ContentCollection, Entry, ListResult } from '../../contentEntries';
import { FEED_SNAPSHOT_LIMITS, parseSnapshot, rowsFileOf, type FeedRows } from './feedSnapshot';

type FeedConfig = Extract<SourceConfig, { readonly kind: 'rss-feed' }>;

export function feedLoaderConfig(collection: ContentCollection): FeedConfig | undefined {
  const loader: unknown = collection.loader;
  if (typeof loader !== 'object' || loader === null || !('name' in loader) || !('source' in loader)) {
    return undefined;
  }
  if (loader.name !== SOURCE_LOADER_NAMES['rss-feed']) {
    return undefined;
  }
  const config = parseSourceConfig(loader.source);
  return config.ok && config.value.kind === 'rss-feed' ? config.value : undefined;
}

export function feedRowsOf(projectPath: string, collection: string, config: FeedConfig): FeedRows | undefined {
  const file = rowsFileOf(config, collection);
  const absolute = path.resolve(projectPath, file);
  assert(absolute.startsWith(`${path.resolve(projectPath)}${path.sep}`), 'A feed rows file sits inside its project');
  let text: string;
  try {
    if (fs.statSync(absolute).size > FEED_SNAPSHOT_LIMITS.bytesMax) {
      return undefined;
    }
    text = fs.readFileSync(absolute, 'utf8');
  } catch {
    return undefined;
  }
  return parseSnapshot(text);
}

export function feedSourceListing(projectPath: string, collection: ContentCollection): ListResult | undefined {
  const config = feedLoaderConfig(collection);
  if (config === undefined) {
    return undefined;
  }
  const file = rowsFileOf(config, collection.name);
  const rows = feedRowsOf(projectPath, collection.name, config);
  const entries: Entry[] = (rows?.items ?? []).slice(0, config.itemsMax).map((item) => ({
    id: item.id,
    file,
    format: 'json',
    locator: [],
    data: feedItemData(item),
    title: item.title === '' ? item.id : item.title,
  }));
  assert(entries.length <= config.itemsMax, 'A feed lists at most the posts it keeps');
  return { entries, readOnly: true, shape: 'array', parsed: true };
}
