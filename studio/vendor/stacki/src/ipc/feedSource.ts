import { parseOkResult } from '../../shared/ipc/ipcContract';
import { parseIpcPayload } from '../../shared/ipc/ipcPayloads';
import type { RemoteResult } from '../../shared/properties/cmsRemote';
import { parseSourceStep, type SourceStep } from '../../shared/properties/cmsSources/csvSourceContract';
import {
  parseFeedPreview,
  parseFeedRefreshAnswer,
  type FeedPreview,
  type FeedPreviewRequest,
  type FeedRefreshAnswer,
  type FeedSourceSpec,
} from '../../shared/properties/cmsSources/feedSourceContract';
import { edit, read } from './remoteSource';

export function feedPreview(projectPath: string, preview: FeedPreviewRequest): Promise<RemoteResult<FeedPreview>> {
  return read(projectPath, { operation: 'feed', request: { kind: 'preview', preview } }, parseFeedPreview);
}

export function addFeedSource(projectPath: string, spec: FeedSourceSpec, revision: string): Promise<RemoteResult<SourceStep>> {
  return edit(projectPath, { operation: 'feed', request: { kind: 'add', spec, revision } }, parseSourceStep);
}

export function replaceFeedLink(projectPath: string, collection: string, url: string, revision: string): Promise<RemoteResult<SourceStep>> {
  return edit(projectPath, { operation: 'feed', request: { kind: 'replace', collection, url, revision } }, parseSourceStep);
}

export function refreshFeedSource(projectPath: string, collection: string): Promise<RemoteResult<FeedRefreshAnswer>> {
  return edit(projectPath, { operation: 'feed', request: { kind: 'refresh', collection } }, parseFeedRefreshAnswer);
}

export async function openFeedInBrowser(url: string): Promise<void> {
  parseOkResult(await window.avb.openExternal(parseIpcPayload('shell:openExternal', url)));
}
