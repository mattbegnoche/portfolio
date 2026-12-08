import type { ExplorerPath } from '../../shared/ipc/fileExplorer';
import { parseCodeFormatReply, type CodeFormatReply } from '../../shared/ipc/codeIntel';
import { parseIpcPayload } from '../../shared/ipc/ipcPayloads';

export async function formatFileText(projectPath: string, path: ExplorerPath, text: string): Promise<CodeFormatReply> {
  const payload = parseIpcPayload('code:format', { projectPath, path, text });
  return parseCodeFormatReply(await window.avb.codeFormat(payload));
}
