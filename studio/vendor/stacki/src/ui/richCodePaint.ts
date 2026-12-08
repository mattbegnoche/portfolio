import { assert } from '../../shared/core/assert';
import { LIMITS } from '../../shared/core/limits';
import {
  HTML_BLOCK_CLASS,
  KEPT_CLASS,
  MDX_COMPONENT_CLASS,
  MDX_EXPRESSION_CLASS,
  MDX_IMPORTS_CLASS,
  MDX_INLINE_COMPONENT_CLASS,
} from '../../shared/page/markdownRead';
import { astroCodeLinesNow } from './astroHighlight';
import { codeTokenLines, languageNamed, type CodeLanguage, type CodeLine, type CodeTokenStyle } from './codeHighlight';
import { blockLanguage, languageIdOf } from './richCodeLanguages';

export const CODE_PAINT_LIMITS = {
  blocksMax: 200,
  looksMax: 64,
} as const;

export const PAINTED_BLOCKS = `pre:not(.${KEPT_CLASS}), .${MDX_EXPRESSION_CLASS}, .${MDX_INLINE_COMPONENT_CLASS}`;

const MDX_CODE_CLASSES = [MDX_COMPONENT_CLASS, MDX_EXPRESSION_CLASS, MDX_IMPORTS_CLASS, MDX_INLINE_COMPONENT_CLASS] as const;

export function paintLanguage(block: Element): CodeLanguage | undefined {
  if (block.classList.contains(HTML_BLOCK_CLASS)) {
    return 'html';
  }
  if (MDX_CODE_CLASSES.some((name) => block.classList.contains(name))) {
    return 'typescript';
  }
  const name = blockLanguage(block);
  return name === '' ? undefined : (languageNamed(name) ?? languageNamed(languageIdOf(name)));
}

export function paintLines(text: string, language: CodeLanguage | undefined): readonly CodeLine[] | undefined {
  if (language === undefined || text.length > LIMITS.syntaxHighlightSliceCharsMax) {
    return undefined;
  }
  return language === 'astro' ? astroCodeLinesNow(text) : codeTokenLines(text, language);
}

interface Painter {
  readonly sheet: CSSStyleSheet;
  readonly looks: Map<string, Highlight>;
}

let painter: Painter | undefined;
const painted = new WeakMap<HTMLElement, readonly { readonly highlight: Highlight; readonly range: Range }[]>();

function painterFor(document: Document): Painter | undefined {
  const view = document.defaultView;
  if (view === null) {
    return undefined;
  }
  const css: unknown = view.CSS;
  if (typeof css !== 'object' || css === null || !('highlights' in css) || typeof view.Highlight !== 'function') {
    return undefined;
  }
  if (!Array.isArray(view.document.adoptedStyleSheets)) {
    return undefined;
  }
  if (painter === undefined) {
    const sheet = new view.CSSStyleSheet();
    view.document.adoptedStyleSheets = [...view.document.adoptedStyleSheets, sheet];
    painter = { sheet, looks: new Map() };
  }
  return painter;
}

function highlightFor(current: Painter, style: CodeTokenStyle): Highlight | undefined {
  const key = `${style.color ?? ''}|${style.textDecoration ?? ''}`;
  const known = current.looks.get(key);
  if (known !== undefined) {
    return known;
  }
  if (current.looks.size >= CODE_PAINT_LIMITS.looksMax) {
    return undefined;
  }
  const name = `stacki-code-${String(current.looks.size)}`;
  const highlight = new Highlight();
  CSS.highlights.set(name, highlight);
  const declarations = [
    style.color === undefined ? '' : `color: ${style.color};`,
    style.textDecoration === undefined ? '' : `text-decoration: ${style.textDecoration};`,
  ];
  current.sheet.insertRule(`::highlight(${name}) { ${declarations.join(' ')} }`, current.sheet.cssRules.length);
  current.looks.set(key, highlight);
  assert(current.looks.size <= CODE_PAINT_LIMITS.looksMax, 'Token looks are bounded');
  return highlight;
}

export function paintCodeBlocks(host: HTMLElement): void {
  const current = painterFor(host.ownerDocument);
  if (current === undefined) {
    return;
  }
  for (const { highlight, range } of painted.get(host) ?? []) {
    highlight.delete(range);
  }
  const ranges: { readonly highlight: Highlight; readonly range: Range }[] = [];
  const blocks = [...host.querySelectorAll(PAINTED_BLOCKS)].slice(0, CODE_PAINT_LIMITS.blocksMax);
  for (const block of blocks) {
    const texts = textPositions(block);
    const lines = paintLines(texts.text, paintLanguage(block));
    if (lines === undefined) {
      continue;
    }
    let offset = 0;
    for (const [index, line] of lines.entries()) {
      offset += index > 0 ? 1 : 0;
      for (const token of line) {
        const highlight = token.style === undefined ? undefined : highlightFor(current, token.style);
        if (highlight !== undefined) {
          const range = rangeAt(block.ownerDocument, texts, offset, offset + token.text.length);
          if (range !== undefined) {
            highlight.add(range);
            ranges.push({ highlight, range });
          }
        }
        offset += token.text.length;
      }
    }
  }
  painted.set(host, ranges);
}

export function unpaintCodeBlocks(host: HTMLElement): void {
  for (const { highlight, range } of painted.get(host) ?? []) {
    highlight.delete(range);
  }
  painted.delete(host);
}

export function blockText(block: Element): string {
  return textPositions(block).text;
}

interface TextPositions {
  readonly text: string;
  readonly nodes: readonly { readonly node: Text; readonly start: number }[];
}

function textPositions(block: Element): TextPositions {
  const walker = block.ownerDocument.createTreeWalker(block, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  const nodes: { readonly node: Text; readonly start: number }[] = [];
  let text = '';
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    if (node instanceof Text) {
      nodes.push({ node, start: text.length });
      text += node.data;
    } else if (node instanceof Element && node.localName === 'br') {
      text += '\n';
    }
  }
  return { text, nodes };
}

function rangeAt(document: Document, texts: TextPositions, from: number, to: number): Range | undefined {
  const start = pointAt(texts, from, 'start');
  const end = pointAt(texts, to, 'end');
  if (start === undefined || end === undefined) {
    return undefined;
  }
  const range = document.createRange();
  range.setStart(start.node, start.offset);
  range.setEnd(end.node, end.offset);
  return range;
}

function pointAt(texts: TextPositions, position: number, side: 'start' | 'end'): { readonly node: Text; readonly offset: number } | undefined {
  for (const { node, start } of texts.nodes) {
    const end = start + node.data.length;
    const inside = side === 'start' ? position >= start && position < end : position > start && position <= end;
    if (inside) {
      return { node, offset: position - start };
    }
  }
  return undefined;
}
