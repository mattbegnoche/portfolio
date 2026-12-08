import { assert } from '../../../../../shared/core/assert';
import { parseAstroCollectionName } from '../../../../../shared/properties/astroContent';
import type { DiscoveredFeed, FeedPreview, FeedSnapshotChoice, FeedSourceSpec } from '../../../../../shared/properties/cmsSources/feedSourceContract';
import { FEED_SOURCE_LIMITS } from '../../../../../shared/properties/cmsSources/feedSourceContract';
import type { FeedIdSource } from '../../../../../shared/properties/dataSources/feed/feedRead';

export type FeedLookup =
  | { readonly kind: 'none' }
  | { readonly kind: 'loading'; readonly url: string }
  | { readonly kind: 'feed'; readonly preview: Extract<FeedPreview, { kind: 'feed' }> }
  | { readonly kind: 'choices'; readonly feeds: readonly DiscoveredFeed[]; readonly chosen: string | undefined };

export interface FeedStepState {
  readonly address: string;
  readonly lookup: FeedLookup;
  readonly idFrom: FeedIdSource | undefined;
  readonly itemsMax: number;
  readonly snapshot: FeedSnapshotChoice;
  readonly name: string | undefined;
}

export const FEED_STEP_START: FeedStepState = {
  address: '',
  lookup: { kind: 'none' },
  idFrom: undefined,
  itemsMax: FEED_SOURCE_LIMITS.itemsDefault,
  snapshot: 'committed',
  name: undefined,
};

export const ITEMS_CHOICES = [10, 25, 50, 100, 200] as const;

export function nameShown(state: FeedStepState): string {
  if (state.name !== undefined) {
    return state.name;
  }
  return state.lookup.kind === 'feed' ? (collectionNameOf(state.lookup.preview.title) ?? 'feed') : '';
}

export function collectionNameOf(label: string): string | undefined {
  try {
    return parseAstroCollectionName(label);
  } catch {
    return undefined;
  }
}

export function specOf(state: FeedStepState): FeedSourceSpec | undefined {
  if (state.lookup.kind !== 'feed') {
    return undefined;
  }
  const collection = collectionNameOf(nameShown(state));
  if (collection === undefined) {
    return undefined;
  }
  assert(state.itemsMax >= 1, 'A feed keeps at least one post');
  assert(state.itemsMax <= FEED_SOURCE_LIMITS.itemsMax, 'A feed keeps at most 200 posts');
  return { collection, url: state.lookup.preview.url, itemsMax: state.itemsMax, idFrom: state.lookup.preview.idFrom, snapshot: state.snapshot };
}

export function restoredState(spec: FeedSourceSpec): FeedStepState {
  return { address: spec.url, lookup: { kind: 'none' }, idFrom: spec.idFrom, itemsMax: spec.itemsMax, snapshot: spec.snapshot, name: spec.collection };
}
