import { assert } from '../../../../shared/core/assert';
import type { RemoteResult } from '../../../../shared/properties/cmsRemote';
import type { WebSourceInfo } from '../../../../shared/properties/cmsSources/collectionSource';
import type { CmsSourceKind } from '../../../../shared/properties/cmsSources/sourceKinds';
import { described, type Described } from '../../../../shared/properties/i18n/messageRef';
import { canFetchWebSources } from '../../../ipc/editorEnvironment';
import { refreshFeedSource } from '../../../ipc/feedSource';
import { refreshSheet } from '../../../ipc/sheetSource';
import { refreshRestSource } from './rest/restBridge';

export interface RefreshTarget {
  readonly projectPath: string;
  readonly collection: string;
  readonly kind: CmsSourceKind;
  readonly web?: WebSourceInfo | undefined;
}

export type RefreshOutcome =
  | { readonly kind: 'nothing-to-refresh' }
  | { readonly kind: 'refreshed'; readonly fetchedAtMs: number }
  | { readonly kind: 'failed'; readonly problem: 'unreachable' | 'not-ready'; readonly reason?: Described | undefined };

export type SourceRefresher = (target: RefreshTarget) => Promise<RefreshOutcome>;

type WebRefresh = (projectPath: string, collection: string) => Promise<RemoteResult<{ readonly fetchedAtMs: number }>>;

export const refreshSource: SourceRefresher = (target) => {
  assert(target.collection.length > 0, 'A refresh names its collection');
  assert(target.projectPath.length > 0, 'A refresh names its project');
  switch (target.kind) {
    case 'content-collection':
    case 'data-file':
    case 'csv-file':
    case 'code-loader':
    case 'connected-cms':
      return Promise.resolve({ kind: 'nothing-to-refresh' });
    case 'sheet-link':
      return refreshWeb(target, refreshSheet);
    case 'rest-api':
      return refreshWeb(target, refreshRestSource);
    case 'rss-feed':
      return refreshWeb(target, refreshFeedSource);
    default: {
      const exhaustive: never = target.kind;
      return exhaustive;
    }
  }
};

async function refreshWeb(target: RefreshTarget, refresh: WebRefresh): Promise<RefreshOutcome> {
  if (!canFetchWebSources) {
    return { kind: 'failed', problem: 'not-ready', reason: described('cmsSources.web.desktopOnly') };
  }
  const result = await refresh(target.projectPath, target.collection);
  if (!result.ok) {
    return { kind: 'failed', problem: 'unreachable', reason: result };
  }
  assert(Number.isSafeInteger(result.value.fetchedAtMs), 'A refresh says when it fetched');
  return { kind: 'refreshed', fetchedAtMs: result.value.fetchedAtMs };
}
