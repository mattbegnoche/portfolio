import { parseOkResult } from '../../shared/ipc/ipcContract';
import { parseIpcPayload } from '../../shared/ipc/ipcPayloads';
import type { RemoteResult } from '../../shared/properties/cmsRemote';
import { parseSourceStep, type SourceStep } from '../../shared/properties/cmsSources/csvSourceContract';
import { parseSheetLink } from '../../shared/properties/cmsSources/sheet/sheetLink';
import {
  parseSheetPreview,
  parseSheetRefreshed,
  parseSheetStatus,
  type SheetPreview,
  type SheetPreviewRequest,
  type SheetRefreshed,
  type SheetSourceSpec,
  type SheetStatus,
} from '../../shared/properties/cmsSources/sheet/sheetSourceContract';
import { edit, read } from './remoteSource';

export function sheetPreview(projectPath: string, preview: SheetPreviewRequest): Promise<RemoteResult<SheetPreview>> {
  return read(projectPath, { operation: 'sheetRead', request: { kind: 'preview', preview } }, parseSheetPreview);
}

export function sheetStatus(projectPath: string, collection: string): Promise<RemoteResult<SheetStatus>> {
  return read(projectPath, { operation: 'sheetRead', request: { kind: 'status', collection } }, parseSheetStatus);
}

export function addSheetSource(projectPath: string, spec: SheetSourceSpec, revision: string): Promise<RemoteResult<SourceStep>> {
  return edit(projectPath, { operation: 'sheetEdit', request: { kind: 'add', spec, revision } }, parseSourceStep);
}

export function replaceSheetLink(projectPath: string, collection: string, link: string, revision: string): Promise<RemoteResult<SourceStep>> {
  return edit(projectPath, { operation: 'sheetEdit', request: { kind: 'replace-link', collection, link, revision } }, parseSourceStep);
}

export function refreshSheet(projectPath: string, collection: string): Promise<RemoteResult<SheetRefreshed>> {
  return edit(projectPath, { operation: 'sheetEdit', request: { kind: 'refresh', collection } }, parseSheetRefreshed);
}

export async function openSheetInBrowser(url: string): Promise<void> {
  const link = parseSheetLink(url);
  if (!link.ok || !url.startsWith('https://')) {
    throw new Error('Only a public https link is opened.');
  }
  parseOkResult(await window.avb.openExternal(parseIpcPayload('shell:openExternal', url)));
}
