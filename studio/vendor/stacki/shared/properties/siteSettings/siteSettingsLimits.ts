import { PLATFORM_LIMITS } from '../../core/limits';

export const SITE_SETTINGS_LIMITS = {
  valueCharsMax: 2048,
  listItemsMax: 64,
  changesMax: 8,
  integrationsMax: 64,
  envNamesMax: 128,
  examplesMax: 4,
  affectedFilesMax: 40,
  filesScannedMax: PLATFORM_LIMITS.arrayLengthMax,
  undoEntriesMax: 32,
  sourceCharsMax: PLATFORM_LIMITS.stringUnitsMax,
} as const satisfies Record<string, number>;
