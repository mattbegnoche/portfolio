/// <reference lib="dom" />
import { assert } from '../core/assert';
import { safePasteLink, type PasteImage } from './paste/pasteModel';
import { clipboardBlocks, plainBlocks, type ClipboardContent } from './paste/pasteSource';
import { writePaste, type PasteImageDecision, type PasteProfile, type PendingPasteImage } from './paste/pasteWrite';
import { insertRichBlocks, isBlockElement, richCaret, type RichHistory } from './richBlockDom';

export { safePasteLink as safeHTMLLink };

export interface RichPaste {
  readonly clipboard: ClipboardContent;
  readonly plain: boolean;
}

export interface RichPasteImages {
  readonly saves: boolean;
  readonly keep: (address: string) => string | undefined;
}

export interface RichPasteTarget {
  readonly host: HTMLElement;
  readonly history: RichHistory;
  readonly kind: 'rich' | 'line';
  readonly tables: PasteProfile['tables'];
  readonly markdown: boolean;
  readonly images: RichPasteImages | undefined;
  readonly markdownHTML: (markdown: string) => string;
}

export interface RichPasteOutcome {
  readonly pending: readonly PendingPasteImage[];
  readonly dropped: number;
}

const NOTHING: RichPasteOutcome = { pending: [], dropped: 0 };

export function pasteRichText(target: RichPasteTarget, paste: RichPaste): RichPasteOutcome {
  assert(target.kind === 'rich' || target.images === undefined, 'A line of words holds no images');
  const document = target.host.ownerDocument;
  const { text } = paste.clipboard;
  const address = text.trim();
  const range = richCaret(target.host);
  assert(target.host.contains(range.commonAncestorContainer), 'The paste goes into the editor');
  if (inLiteralCode(target.host, range)) {
    if (text !== '') {
      document.execCommand('insertText', false, text.replaceAll('\r\n', '\n'));
    }
    return NOTHING;
  }
  if (!paste.plain && !range.collapsed && /^(?:https?:\/\/|mailto:|tel:)\S+$/i.test(address)) {
    document.execCommand('createLink', false, address);
    return NOTHING;
  }
  const parser = document.defaultView?.DOMParser;
  assert(parser !== undefined, 'An editor lives in a window');
  const blocks = paste.plain ? plainBlocks(text) : clipboardBlocks(paste.clipboard, { parser: new parser(), markdownHTML: target.markdownHTML });
  const inline = target.kind === 'line' || inCell(target.host, range);
  const written = writePaste(blocks, profileOf(target, inline ? 'inline' : 'full'), pasteMark());
  assert(written.pending.length === 0 || target.images?.saves === true, 'Images are set aside only where they can be saved');
  const outcome: RichPasteOutcome = { pending: written.pending, dropped: written.dropped };
  if (written.html !== '') {
    place(target, range, written.html, text);
  } else if (paste.plain && text !== '') {
    document.execCommand('insertText', false, text);
  }
  return outcome;
}

function profileOf(target: RichPasteTarget, blocks: PasteProfile['blocks']): PasteProfile {
  const { images } = target;
  const image = (pasted: PasteImage): PasteImageDecision => {
    if (images === undefined) {
      return { kind: 'drop' };
    }
    if (pasted.source.kind === 'address') {
      const kept = images.keep(pasted.source.address);
      return kept === undefined ? { kind: 'drop' } : { kind: 'keep', address: kept };
    }
    return pasted.source.kind !== 'refused' && images.saves ? { kind: 'pending' } : { kind: 'drop' };
  };
  return { blocks, tables: target.tables, markdown: target.markdown, image };
}

function pasteMark(): string {
  const random = new Uint32Array(2);
  crypto.getRandomValues(random);
  const mark = `p${random[0]?.toString(36) ?? ''}${random[1]?.toString(36) ?? ''}`;
  assert(/^p[a-z0-9]{2,}$/.test(mark), 'A paste is named by a plain token');
  return mark;
}

function place(target: RichPasteTarget, range: Range, html: string, text: string): void {
  assert(html !== '', 'There is something to place');
  const document = target.host.ownerDocument;
  const holder = document.createElement('template');
  holder.innerHTML = html;
  const nodes = Array.from(holder.content.childNodes);
  const blocks = nodes.filter((node) => node instanceof Element && isBlockElement(node));
  const [only] = nodes;
  const joined = nodes.length === 1 && only instanceof Element && only.tagName === 'P' ? only.innerHTML : blocks.length === 0 ? html : undefined;
  if (joined !== undefined) {
    const before = /^[ \u00a0]/.test(text) ? '&nbsp;' : '';
    const after = /[ \u00a0]$/.test(text) ? '&nbsp;' : '';
    document.execCommand('insertHTML', false, `${before}${joined}${after}`);
    return;
  }
  assert(target.kind === 'rich', 'A line of words is written no blocks');
  const placed = asBlocks(document, Array.from(document.importNode(holder.content, true).childNodes));
  target.history.record(() => insertRichBlocks(target.host, range, placed));
}

function asBlocks(document: Document, nodes: readonly ChildNode[]): readonly Element[] {
  const blocks: Element[] = [];
  let run: ChildNode[] = [];
  const close = () => {
    if (run.length > 0) {
      const paragraph = document.createElement('p');
      paragraph.append(...run);
      blocks.push(paragraph);
      run = [];
    }
  };
  for (const node of nodes) {
    if (node instanceof Element && isBlockElement(node)) {
      close();
      blocks.push(node);
    } else {
      run.push(node);
    }
  }
  close();
  assert(blocks.every(isBlockElement), 'Everything placed beside a block is a block');
  return blocks;
}

function ancestorWithin(host: HTMLElement, node: Node, selector: string): Element | undefined {
  const element = node instanceof Element ? node : (node.parentElement ?? undefined);
  const found = element?.closest(selector) ?? undefined;
  return found !== undefined && found !== host && host.contains(found) ? found : undefined;
}

function inLiteralCode(host: HTMLElement, range: Range): boolean {
  return ancestorWithin(host, range.startContainer, 'pre, code') !== undefined;
}

function inCell(host: HTMLElement, range: Range): boolean {
  return ancestorWithin(host, range.startContainer, 'td, th') !== undefined;
}
