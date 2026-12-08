
import { assert } from '../../../shared/core/assert';
import { RICH_PREVIEW_LIMITS, type PreviewMark, type PreviewNode } from './richPreviewNodes';
import type { PreviewToken } from './richPreviewTokens';

const MARKS: ReadonlyMap<string, PreviewMark> = new Map([
  ['em', 'italic'],
  ['i', 'italic'],
  ['cite', 'italic'],
  ['var', 'italic'],
  ['dfn', 'italic'],
  ['strong', 'bold'],
  ['b', 'bold'],
  ['u', 'underline'],
  ['ins', 'underline'],
  ['s', 'strike'],
  ['del', 'strike'],
  ['strike', 'strike'],
  ['code', 'code'],
  ['kbd', 'code'],
  ['samp', 'code'],
  ['tt', 'code'],
  ['sup', 'sup'],
  ['sub', 'sub'],
]);
const TRANSPARENT: ReadonlySet<string> = new Set([
  'span',
  'font',
  'mark',
  'small',
  'big',
  'abbr',
  'q',
  'time',
  'data',
  'bdi',
  'bdo',
  'label',
  'nobr',
  'picture',
]);
const BLOCKS: ReadonlySet<string> = new Set([
  'p',
  'div',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'ul',
  'ol',
  'li',
  'dl',
  'dt',
  'dd',
  'blockquote',
  'pre',
  'section',
  'article',
  'header',
  'footer',
  'main',
  'aside',
  'nav',
  'figure',
  'figcaption',
  'table',
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'td',
  'th',
  'caption',
  'address',
  'details',
  'summary',
  'fieldset',
  'legend',
  'hgroup',
]);
const NOTHING: ReadonlySet<string> = new Set(['wbr', 'meta', 'link', 'base', 'col', 'colgroup', 'param', 'source', 'track', 'area', 'input', 'embed', 'frame']);
const LINK_SCHEMES: ReadonlySet<string> = new Set(['http', 'https', 'mailto', 'tel']);

interface Frame {
  readonly name: string;
  readonly mark: PreviewMark | undefined;
  readonly block: boolean;
  readonly content: PreviewNode[];
}

interface FrameStart {
  readonly name: string;
  readonly mark: PreviewMark | undefined;
  readonly block: boolean;
  readonly selfClosing: boolean;
}

export class PreviewTreeBuilder {
  private readonly stack: Frame[] = [{ name: '', mark: undefined, block: false, content: [] }];
  private count = 0;
  private clippedByBound = false;
  private afterSpace = true;

  full(): boolean {
    return this.count >= RICH_PREVIEW_LIMITS.nodesMax;
  }

  read(token: PreviewToken): void {
    assert(!this.full(), 'PreviewTreeBuilder.read: no token is read past the node bound');
    switch (token.kind) {
      case 'text':
        this.addText(token.text);
        return;
      case 'close':
        this.closeNamed(tagKey(token.name));
        return;
      case 'open':
        this.open(token);
        return;
      default: {
        const exhaustive: never = token;
        return exhaustive;
      }
    }
  }

  finish(): { readonly nodes: readonly PreviewNode[]; readonly clipped: boolean } {
    while (this.stack.length > 1) {
      this.closeTop();
    }
    const root = this.stack[0];
    assert(root !== undefined, 'PreviewTreeBuilder.finish: the root frame outlives the tokens');
    assert(this.count <= RICH_PREVIEW_LIMITS.nodesMax + 2 * RICH_PREVIEW_LIMITS.depthMax + 1, 'PreviewTreeBuilder.finish: the node bound holds');
    return { nodes: trimmedEnd(root.content), clipped: this.clippedByBound || this.full() };
  }

  private open(token: Extract<PreviewToken, { kind: 'open' }>): void {
    const key = tagKey(token.name);
    const start = { name: key, mark: undefined, block: false, selfClosing: token.selfClosing };
    if (key === token.name && /^[A-Z]/.test(token.name)) {
      this.addChip(token.name);
      this.push(start);
      return;
    }
    if (key === 'br') {
      this.addNode({ kind: 'break' });
      this.afterSpace = true;
      return;
    }
    if (key === 'img') {
      this.addNode({ kind: 'image', alt: (token.attributes.get('alt') ?? '').replace(/\s+/g, ' ').trim() });
      this.afterSpace = false;
      return;
    }
    if (key === 'hr') {
      this.addText(' ');
      return;
    }
    if (NOTHING.has(key)) {
      return;
    }
    if (key === 'a') {
      this.push({ ...start, mark: linkMark(token.attributes.get('href')) });
      return;
    }
    const mark = MARKS.get(key);
    if (mark !== undefined) {
      this.push({ ...start, mark });
      return;
    }
    if (TRANSPARENT.has(key)) {
      this.push(start);
      return;
    }
    if (BLOCKS.has(key)) {
      this.addText(' ');
      this.push({ ...start, block: true });
      return;
    }
    this.addChip(key);
    this.push(start);
  }

  private push(start: FrameStart): void {
    if (start.selfClosing) {
      return;
    }
    if (this.stack.length > RICH_PREVIEW_LIMITS.depthMax) {
      this.clippedByBound = true;
      return;
    }
    this.stack.push({ name: start.name, mark: start.mark, block: start.block, content: [] });
    assert(this.stack.length <= RICH_PREVIEW_LIMITS.depthMax + 1, 'PreviewTreeBuilder.push: the depth bound holds');
  }

  private closeNamed(name: string): void {
    let found = -1;
    for (let index = this.stack.length - 1; index > 0; index -= 1) {
      if (this.stack[index]?.name === name) {
        found = index;
        break;
      }
    }
    if (found === -1) {
      return;
    }
    while (this.stack.length > found) {
      this.closeTop();
    }
    assert(this.stack.length === found, 'PreviewTreeBuilder.closeNamed: the named frame is closed');
  }

  private closeTop(): void {
    assert(this.stack.length > 1, 'PreviewTreeBuilder.closeTop: the root frame is never closed');
    const frame = this.stack.pop();
    const parent = this.stack[this.stack.length - 1];
    assert(frame !== undefined, 'PreviewTreeBuilder.closeTop: a frame was open');
    assert(parent !== undefined, 'PreviewTreeBuilder.closeTop: a frame has a parent');
    if (frame.mark !== undefined && frame.content.length > 0) {
      parent.content.push({ kind: 'mark', mark: frame.mark, children: frame.content });
    } else {
      parent.content.push(...frame.content);
    }
    if (frame.block) {
      this.addText(' ');
    }
  }

  private addChip(name: string): void {
    this.addNode({ kind: 'chip', name });
    this.afterSpace = false;
  }

  private addNode(node: PreviewNode): void {
    const top = this.stack[this.stack.length - 1];
    assert(top !== undefined, 'PreviewTreeBuilder.addNode: a frame is open');
    top.content.push(node);
    this.count += 1;
  }

  private addText(text: string): void {
    let words = text.replace(/[ \t\n\r\f]+/g, ' ');
    if (this.afterSpace && words.startsWith(' ')) {
      words = words.slice(1);
    }
    if (words === '') {
      return;
    }
    this.afterSpace = words.endsWith(' ');
    this.addNode({ kind: 'text', text: words });
  }
}

function linkMark(href: string | undefined): PreviewMark | undefined {
  if (href === undefined) {
    return undefined;
  }
  const address = href.replace(/[\u0000- \u007f]+/g, '').toLowerCase();
  if (address === '') {
    return undefined;
  }
  const scheme = /^([a-z][a-z0-9+.-]*):/.exec(address);
  if (scheme === null) {
    return 'link';
  }
  return LINK_SCHEMES.has(scheme[1] ?? '') ? 'link' : undefined;
}

function tagKey(name: string): string {
  const component = /^[A-Z]/.test(name) && /[a-z]/.test(name);
  return component ? name : name.toLowerCase();
}

function trimmedEnd(nodes: readonly PreviewNode[]): readonly PreviewNode[] {
  const last = nodes[nodes.length - 1];
  if (last === undefined) {
    return nodes;
  }
  if (last.kind === 'text' && last.text.endsWith(' ')) {
    const text = last.text.trimEnd();
    return text === '' ? nodes.slice(0, -1) : [...nodes.slice(0, -1), { kind: 'text', text }];
  }
  return nodes;
}
