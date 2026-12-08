import { assert } from '../../../shared/core/assert';
import { LIMITS } from '../../../shared/core/limits';
import { RICH_CLIPBOARD_TYPE, parseRichClipboard, richClipboardPayload } from './richClipboard';
import { domToNodes, isChippable, nodesToHtml, type InlineNode } from './richContentModel';

export function richCopySelection(host: HTMLElement, data: DataTransfer): boolean {
  const range = selectionIn(host);
  if (range === undefined) {
    return false;
  }
  const holder = host.ownerDocument.createElement('div');
  holder.append(range.cloneContents());
  const nodes = domToNodes(holder);
  data.setData('text/plain', richPlainText(nodes));
  data.setData(
    'text/html',
    nodesToHtml(nodes, () => false),
  );
  const payload = richClipboardPayload(nodes);
  if (payload !== undefined) {
    data.setData(RICH_CLIPBOARD_TYPE, payload);
  }
  return true;
}

export function richPasteChips(data: DataTransfer): boolean {
  const nodes = parseRichClipboard(data.getData(RICH_CLIPBOARD_TYPE));
  if (nodes === undefined) {
    return false;
  }
  const html = nodesToHtml(nodes, isChippable);
  if (html !== '') {
    document.execCommand('insertHTML', false, html);
  }
  return true;
}

export function richPlainText(nodes: readonly InlineNode[]): string {
  let out = '';
  const pending: InlineNode[] = [...nodes].reverse();
  for (let visited = 0; pending.length > 0; visited++) {
    assert(visited <= LIMITS.treeNodesMax, 'richPlainText: the node count is bounded');
    const node = pending.pop();
    assert(node !== undefined, 'richPlainText: a pending node exists');
    if (node.kind === 'text') {
      out += node.value;
    } else if (node.kind === 'expr') {
      out += node.value;
    } else if (node.name === 'br') {
      out += '\n';
    } else {
      pending.push(...[...(node.children ?? [])].reverse());
    }
  }
  return out;
}

function selectionIn(host: HTMLElement): Range | undefined {
  const selection = host.ownerDocument.getSelection();
  if (selection === null || selection.rangeCount === 0 || selection.isCollapsed) {
    return undefined;
  }
  const range = selection.getRangeAt(0);
  if (!host.contains(range.startContainer)) {
    return undefined;
  }
  if (!host.contains(range.endContainer)) {
    return undefined;
  }
  return range;
}
