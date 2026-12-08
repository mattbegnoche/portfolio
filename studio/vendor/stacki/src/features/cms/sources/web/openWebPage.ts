import { parseOkResult } from '../../../../../shared/ipc/ipcContract';
import { parseIpcPayload } from '../../../../../shared/ipc/ipcPayloads';

export async function openWebPage(url: string): Promise<void> {
  if (!url.startsWith('https://')) {
    throw new Error('Only an https link is opened.');
  }
  parseOkResult(await window.avb.openExternal(parseIpcPayload('shell:openExternal', url)));
}
