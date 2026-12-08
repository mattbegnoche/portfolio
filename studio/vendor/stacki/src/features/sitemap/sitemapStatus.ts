import { assert } from '../../../shared/core/assert';
import type { GeneratedReply, GeneratedResult } from '../../../shared/properties/seo/seoGenerated';
import type { GeneratedLoad, BuildFreshness } from '../../ui/seo/useGenerated';

export type SitemapVersion = 'result' | 'last-build';

export type SitemapFreshness = 'live' | 'current' | 'stale' | 'earlier';

export type SitemapNext = 'build' | 'start-preview' | 'desktop' | 'nothing';

export type SitemapRebuild = 'ready' | 'busy' | 'none';

export type SitemapStatus =
  | { readonly kind: 'reading' }
  | { readonly kind: 'empty'; readonly next: SitemapNext; readonly building: boolean }
  | {
      readonly kind: 'shown';
      readonly version: SitemapVersion;
      readonly result: GeneratedResult;
      readonly freshness: SitemapFreshness;
      readonly rebuild: SitemapRebuild;
      readonly versions: readonly SitemapVersion[];
    };

export interface SitemapStatusInput {
  readonly load: GeneratedLoad;
  readonly building: boolean;
  readonly built: BuildFreshness | undefined;
  readonly hostBuilds: boolean;
  readonly hostStarts: boolean;
  readonly picked: SitemapVersion | undefined;
}

export function realResult(result: GeneratedResult | undefined): GeneratedResult | undefined {
  if (result === undefined) {
    return undefined;
  }
  return result.origin === 'preview' ? undefined : result;
}

export function versionsOf(reply: GeneratedReply): readonly SitemapVersion[] {
  const versions: SitemapVersion[] = [];
  if (realResult(reply.result) !== undefined) {
    versions.push('result');
  }
  if (realResult(reply.lastBuild) !== undefined) {
    versions.push('last-build');
  }
  assert(versions.length <= 2, 'A result and an earlier build at most');
  return versions;
}

function freshnessOf(result: GeneratedResult, built: BuildFreshness | undefined): SitemapFreshness {
  assert(realResult(result) !== undefined, 'A worked-out result is never shown as the sitemap');
  switch (result.origin) {
    case 'served':
      return 'live';
    case 'built':
      return built === 'stale' ? 'stale' : 'current';
    case 'last-build':
    case 'preview':
      return 'earlier';
    default: {
      const exhaustive: never = result.origin;
      return exhaustive;
    }
  }
}

function nextOf(reply: GeneratedReply, input: SitemapStatusInput): SitemapNext {
  if (reply.buildable && input.hostBuilds) {
    return 'build';
  }
  if (reply.served && !reply.running && input.hostStarts) {
    return 'start-preview';
  }
  if (!input.hostBuilds) {
    return 'desktop';
  }
  return 'nothing';
}

export function sitemapStatus(input: SitemapStatusInput): SitemapStatus {
  if (input.load.kind === 'loading') {
    return { kind: 'reading' };
  }
  const reply = input.load.reply;
  const versions = versionsOf(reply);
  const [best] = versions;
  if (best === undefined) {
    const next = nextOf(reply, input);
    assert(!input.building || input.hostBuilds, 'A build runs only where the host builds');
    return { kind: 'empty', next, building: input.building };
  }
  const version = input.picked !== undefined && versions.includes(input.picked) ? input.picked : best;
  const result = version === 'result' ? realResult(reply.result) : realResult(reply.lastBuild);
  assert(result !== undefined, 'A listed version has its result');
  const freshness = freshnessOf(result, input.built);
  const canBuild = reply.buildable && input.hostBuilds && freshness !== 'live';
  const rebuild: SitemapRebuild = canBuild ? (input.building ? 'busy' : 'ready') : 'none';
  return { kind: 'shown', version, result, freshness, rebuild, versions };
}
