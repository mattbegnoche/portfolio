import { assert } from '../../../core/assert';
import { FEED_LOADER_SOURCE } from '../../generated/feedLoaderSource';
import { hasSourceMarker } from '../../cmsSources/loaderRecognition';
import { SOURCE_LOADER_FILES } from '../../cmsSources/sourceKinds';

export const FEED_LOADER_LIMITS = {
  sourceBytesMax: 80 * 1024,
} as const satisfies Record<string, number>;

export const FEED_LOADER_VERSION = 1;

export const FEED_LOADER_PATH = SOURCE_LOADER_FILES['rss-feed'];

export const FEED_LOADER_TEXT: string = FEED_LOADER_SOURCE;

assert(FEED_LOADER_TEXT.length <= FEED_LOADER_LIMITS.sourceBytesMax, 'The feed loader stays within its size bound');
assert(hasSourceMarker(FEED_LOADER_TEXT, 'rss-feed'), 'The feed loader opens with its marker');
