import { assert } from '../../shared/core/assert';
import type { PasteImageUse, PasteImportImage, PasteImportResult } from '../../shared/properties/pasteImport';
import { importPastedImages } from '../ipc/pasteImagesBridge';
import type { Translator } from '../lib/i18n/localeContext';
import { reportActionToast } from './errorNotices';
import { pasteImportProject } from './pasteImportSlot';

export function reportPastedImagesFailed(count: number, translate: Translator): void {
  if (count > 0) {
    reportActionToast(translate('ui.richPaste.imagesFailed', { count }), 'error', []);
  }
}

export async function savePastedImages(use: PasteImageUse, images: readonly PasteImportImage[]): Promise<ReadonlyMap<string, string>> {
  const project = pasteImportProject();
  const saved = new Map<string, string>();
  if (project === undefined || images.length === 0) {
    return saved;
  }
  let results: readonly PasteImportResult[];
  try {
    results = await importPastedImages(project, use, images);
  } catch (error: unknown) {
    console.warn(`Pasted images not saved: ${String(error)}`);
    return saved;
  }
  for (const result of results) {
    if (result.path !== undefined) {
      saved.set(result.token, result.path);
    }
  }
  assert(saved.size <= images.length, 'There is at most one file for each image');
  return saved;
}
