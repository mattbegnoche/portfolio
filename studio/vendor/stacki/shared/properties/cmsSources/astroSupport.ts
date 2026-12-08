import { assert } from '../../core/assert';
import { sourceDescriptor, type CmsSourceKind } from './sourceKinds';

export interface AstroVersion {
  readonly major: number;
  readonly minor: number;
  readonly patch: number;
}

export const ASTRO_SUPPORT = {
  sourcesMajorMin: 5,
  sortedByIdMajorMin: 6,
  versionCharsMax: 64,
  versionPartMax: 100_000,
} as const satisfies Record<string, number>;

export type SourceSupport = { readonly kind: 'supported' } | { readonly kind: 'unsupported'; readonly reason: 'needs-astro-5' | 'astro-missing' };

export function parseAstroVersion(input: unknown): AstroVersion | undefined {
  if (typeof input !== 'string') {
    return undefined;
  }
  if (input.length > ASTRO_SUPPORT.versionCharsMax) {
    return undefined;
  }
  const match = /^v?(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/.exec(input.trim());
  if (match === null) {
    return undefined;
  }
  const [major, minor, patch] = [match[1], match[2], match[3]].map((part) => Number.parseInt(part ?? '', 10));
  if (major === undefined || minor === undefined || patch === undefined) {
    return undefined;
  }
  const parts = [major, minor, patch];
  if (!parts.every((part) => Number.isSafeInteger(part) && part <= ASTRO_SUPPORT.versionPartMax)) {
    return undefined;
  }
  assert(major >= 0, 'A version part is a whole number');
  return { major, minor, patch };
}

export function sourceSupport(version: AstroVersion | undefined): SourceSupport {
  if (version === undefined) {
    return { kind: 'unsupported', reason: 'astro-missing' };
  }
  if (version.major < ASTRO_SUPPORT.sourcesMajorMin) {
    return { kind: 'unsupported', reason: 'needs-astro-5' };
  }
  assert(version.major >= 5, 'A supported version has the content layer');
  return { kind: 'supported' };
}

export function kindSupport(kind: CmsSourceKind, version: AstroVersion | undefined): SourceSupport {
  if (sourceDescriptor(kind).capabilities.requiresAstro5) {
    return sourceSupport(version);
  }
  return { kind: 'supported' };
}

export function rowOrderIsPageOrder(version: AstroVersion | undefined): boolean {
  if (version === undefined) {
    return false;
  }
  if (version.major < ASTRO_SUPPORT.sortedByIdMajorMin) {
    return version.major >= ASTRO_SUPPORT.sourcesMajorMin;
  }
  return false;
}
