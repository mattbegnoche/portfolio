import { PLATFORM_LIMITS } from '../../core/limits';

export const REDIRECT_LIMITS = {
  addressCharsMax: 2 * 1024 * 1024,
  lineCharsMax: PLATFORM_LIMITS.stringUnitsMax,
  otherSourcesMax: 6,
  undoEntriesMax: 32,
} as const satisfies Record<string, number>;
