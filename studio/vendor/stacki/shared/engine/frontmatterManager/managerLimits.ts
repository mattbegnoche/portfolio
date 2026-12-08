import { PLATFORM_LIMITS } from '../../core/limits';

export const FRONTMATTER_MANAGER_LIMITS = {
  importsMax: PLATFORM_LIMITS.arrayLengthMax,
  variablesMax: 200,
  valueDepthMax: 4,
  valueEntriesMax: 500,
  valueCharsMax: 20_000,
  frontmatterCharsMax: PLATFORM_LIMITS.stringUnitsMax,
  usagesListedMax: 50,
  thumbnailsVisibleMax: 24,
  sourceExcerptCharsMax: 400,
  usageExcerptCharsMax: 80,
  uniqueNameAttemptsMax: 1000,
} as const satisfies Record<string, number>;
