import type { Translator } from '../../lib/i18n/localeContext';
import { cleanErrorKeepingReference } from '../../lib/cleanError';
import { translateErrorText, translateFailure, translateReference } from '../../lib/i18n/translateErrorText';
import { confirmDialog } from '../../ui/ConfirmDialog';
import { restoreGitFile } from './gitChipBridge';

export interface RestoreFileHost {
  readonly projectPath: string;
  readonly translate: Translator;
  readonly showToast: (message: string, kind: 'success' | 'error') => void;
  readonly prepare?: (() => Promise<unknown>) | undefined;
  readonly refresh: () => Promise<unknown>;
}

export const LAST_COMMIT = 'HEAD';

interface Putting {
  readonly reference: string;
  readonly path: string;
  readonly doneText: string;
}

export async function discardFileChanges(host: RestoreFileHost, file: { readonly path: string }): Promise<void> {
  const { translate } = host;
  const name = file.path.slice(file.path.lastIndexOf('/') + 1);
  const confirmed = await confirmDialog({
    title: translate('git.discard.title', { name }),
    body: translate('git.discard.body'),
    confirmLabel: translate('git.discard.confirm'),
    danger: true,
  });
  if (confirmed) {
    await putFileBack(host, { reference: LAST_COMMIT, path: file.path, doneText: translate('git.discard.done', { name }) });
  }
}

export type RestoreUndo = 'undoable' | 'final';

export async function restoreFileFromCommit(
  host: RestoreFileHost,
  request: { readonly commit: { readonly hash: string; readonly subject: string }; readonly path: string; readonly name: string; readonly undo: RestoreUndo },
): Promise<void> {
  const { translate } = host;
  const { commit, name } = request;
  const confirmed = await confirmDialog({
    title: translate('shell.restore.fileTitle', { name }),
    body:
      request.undo === 'undoable'
        ? translate('shell.restore.fileBody', { subject: commit.subject })
        : translate('git.restore.fileBodyFinal', { subject: commit.subject }),
    confirmLabel: translate('shell.restore.fileConfirm'),
    danger: request.undo === 'final',
  });
  if (confirmed) {
    await putFileBack(host, { reference: commit.hash, path: request.path, doneText: translate('shell.restore.fileDone', { name }) });
  }
}

async function putFileBack(host: RestoreFileHost, putting: Putting): Promise<void> {
  const { translate, showToast } = host;
  try {
    await host.prepare?.();
  } catch (error: unknown) {
    showToast(translateErrorText(cleanErrorKeepingReference(error), translate), 'error');
    return;
  }
  const restored = await restoreGitFile(host.projectPath, putting.reference, putting.path);
  if (!restored.ok) {
    showToast(translateFailure(restored, translate), 'error');
    return;
  }
  if (restored.value.missing === true) {
    showToast(translateReference(restored.value.message ?? translate('shell.restore.fileMissing'), restored.value.messageRef, translate), 'error');
    return;
  }
  try {
    await host.refresh();
  } catch (error: unknown) {
    showToast(translateErrorText(cleanErrorKeepingReference(error), translate), 'error');
    return;
  }
  showToast(putting.doneText, 'success');
}
