
import { assert } from '../../../shared/core/assert';
import { PreviewTreeBuilder } from './richPreviewBuilder';
import { RICH_PREVIEW_LIMITS, type PreviewNode, type RichPreviewModel } from './richPreviewNodes';
import { previewTokens } from './richPreviewTokens';

export { RICH_PREVIEW_LIMITS } from './richPreviewNodes';
export type { PreviewMark, PreviewNode, RichPreviewModel } from './richPreviewNodes';

export function hasRichMarkup(text: string): boolean {
  return MARKUP.test(text.slice(0, RICH_PREVIEW_LIMITS.inputCharsMax));
}

const NODES_PER_PREVIEW_MAX = RICH_PREVIEW_LIMITS.nodesMax + 2 * RICH_PREVIEW_LIMITS.depthMax + 1;

const MARKUP = /<\/?[A-Za-z]|<!--|&(?:#[0-9]{1,8}|#[xX][0-9a-fA-F]{1,7}|[A-Za-z][A-Za-z0-9]{1,31});/;

export function richPreviewOf(source: string): RichPreviewModel {
  const inputClipped = source.length > RICH_PREVIEW_LIMITS.inputCharsMax;
  const builder = new PreviewTreeBuilder();
  const scanned = previewTokens(inputClipped ? source.slice(0, RICH_PREVIEW_LIMITS.inputCharsMax) : source);
  for (const token of scanned.tokens) {
    if (builder.full()) {
      break;
    }
    builder.read(token);
  }
  const { nodes, clipped } = builder.finish();
  assert(nodes.length <= NODES_PER_PREVIEW_MAX, 'richPreviewOf: the top level is within the node bound');
  return { nodes, plain: plainOf(nodes), clipped: inputClipped || !scanned.complete || clipped };
}

export function plainOf(nodes: readonly PreviewNode[]): string {
  const parts: string[] = [];
  const pending: PreviewNode[] = [...nodes].reverse();
  let visits = 0;
  while (pending.length > 0) {
    visits += 1;
    assert(visits <= NODES_PER_PREVIEW_MAX * 2, 'plainOf: every node is visited once');
    const node = pending.pop();
    if (node === undefined) {
      break;
    }
    switch (node.kind) {
      case 'text':
        parts.push(node.text);
        break;
      case 'mark':
        pending.push(...[...node.children].reverse());
        break;
      case 'break':
        parts.push('\n');
        break;
      case 'image':
        parts.push(node.alt);
        break;
      case 'chip':
        break;
      default: {
        const exhaustive: never = node;
        return exhaustive;
      }
    }
  }
  const plain = parts
    .join('')
    .replace(/ {2,}/g, ' ')
    .replace(/ *\n */g, '\n')
    .trim();
  return plain.length > RICH_PREVIEW_LIMITS.plainCharsMax ? `${plain.slice(0, RICH_PREVIEW_LIMITS.plainCharsMax)}…` : plain;
}
