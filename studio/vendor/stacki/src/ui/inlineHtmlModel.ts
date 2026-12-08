import { assert } from '../../shared/core/assert';
import { LIMITS } from '../../shared/core/limits';
import { safeHTMLLink } from './htmlFieldModel';

export const INLINE_HTML_TAGS: ReadonlySet<string> = new Set([
  'a',
  'b',
  'br',
  'code',
  'em',
  'i',
  'kbd',
  'mark',
  's',
  'small',
  'span',
  'strike',
  'strong',
  'sub',
  'sup',
  'u',
]);

export const INLINE_HTML_CHARS_MAX = 20_000;

const KEPT_ATTRIBUTES: ReadonlySet<string> = new Set(['class', 'title']);
const LINK_ATTRIBUTES: ReadonlySet<string> = new Set(['href', 'target', 'rel']);

const BLOCK_TAGS: ReadonlySet<string> = new Set([
  'address',
  'article',
  'aside',
  'blockquote',
  'caption',
  'dd',
  'details',
  'div',
  'dl',
  'dt',
  'figcaption',
  'figure',
  'footer',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'header',
  'li',
  'main',
  'nav',
  'ol',
  'p',
  'pre',
  'section',
  'summary',
  'table',
  'tbody',
  'td',
  'tfoot',
  'th',
  'thead',
  'tr',
  'ul',
]);
const DROPPED_TAGS: ReadonlySet<string> = new Set([
  'audio',
  'canvas',
  'embed',
  'hr',
  'iframe',
  'img',
  'input',
  'object',
  'picture',
  'script',
  'select',
  'source',
  'style',
  'svg',
  'template',
  'textarea',
  'video',
]);

export type InlineProjection =
  | { readonly kind: 'inline'; readonly html: string; readonly reshaped: boolean }
  | { readonly kind: 'refused' };

export function inlineProjection(value: string, document: Document): InlineProjection {
  if (value.length > INLINE_HTML_CHARS_MAX) {
    return { kind: 'refused' };
  }
  const template = document.createElement('template');
  template.innerHTML = value;
  const content = template.content;
  const only = onlyParagraph(content);
  const read = inlineNodes(only ?? content, document);
  assert(read.html.length <= value.length * 2 + 64, 'inlineProjection: the projection is bounded by its source');
  return { kind: 'inline', html: read.html, reshaped: read.reshaped };
}

export function inlineWritten(html: string, document: Document): string {
  assert(html.length <= LIMITS.ipcFieldCharsMax, 'inlineWritten: the field content fits one field');
  const template = document.createElement('template');
  template.innerHTML = html;
  const written = inlineNodes(template.content, document).html.replace(/(?:<br>)+$/, '');
  assert(isInlineHTML(written, document), 'inlineWritten: what is written is inline content only');
  return written;
}

export function isInlineHTML(html: string, document: Document): boolean {
  const template = document.createElement('template');
  template.innerHTML = html;
  const elements = Array.from(template.content.querySelectorAll('*'));
  assert(elements.length <= LIMITS.treeNodesMax, 'isInlineHTML: the element count is bounded');
  return elements.every((element) => INLINE_HTML_TAGS.has(element.localName));
}

function onlyParagraph(content: DocumentFragment): Element | undefined {
  const meaningful = Array.from(content.childNodes).filter((node) => !(node.nodeType === 3 && (node.textContent ?? '').trim() === ''));
  const [first] = meaningful;
  return meaningful.length === 1 && first !== undefined && isElement(first) && first.localName === 'p' && first.attributes.length === 0 ? first : undefined;
}

function inlineNodes(root: ParentNode, document: Document): { readonly html: string; readonly reshaped: boolean } {
  const target = document.createElement('div');
  let reshaped = false;
  let count = 0;
  type Step =
    { readonly kind: 'node'; readonly node: Node; readonly parent: Element; readonly depth: number } | { readonly kind: 'break'; readonly parent: Element };
  const stack: Step[] = Array.from(root.childNodes)
    .reverse()
    .map((node) => ({ kind: 'node', node, parent: target, depth: 0 }));
  while (stack.length > 0) {
    count += 1;
    assert(count <= LIMITS.treeNodesMax * 2, 'inlineNodes: the walk is bounded by the tree limit');
    const step = stack.pop();
    assert(step !== undefined, 'inlineNodes: the stack held a step');
    if (step.kind === 'break') {
      const last = step.parent.lastChild;
      if (last !== null && !isBreak(last)) {
        step.parent.append(document.createElement('br'));
      }
      continue;
    }
    const { node, parent, depth } = step;
    assert(depth <= LIMITS.treeDepthMax, 'inlineNodes: nesting is bounded');
    if (node.nodeType === 3) {
      parent.append(document.createTextNode(node.textContent ?? ''));
      continue;
    }
    if (!isElement(node)) {
      reshaped = true;
      continue;
    }
    const name = node.localName;
    const children = Array.from(node.childNodes).reverse();
    if (INLINE_HTML_TAGS.has(name)) {
      const copy = document.createElement(name);
      reshaped = copyAttributes(node, copy) || reshaped;
      parent.append(copy);
      stack.push(...children.map((child): Step => ({ kind: 'node', node: child, parent: copy, depth: depth + 1 })));
      continue;
    }
    reshaped = true;
    if (DROPPED_TAGS.has(name)) {
      continue;
    }
    const block = BLOCK_TAGS.has(name);
    if (block) {
      stack.push({ kind: 'break', parent });
    }
    stack.push(...children.map((child): Step => ({ kind: 'node', node: child, parent, depth: depth + 1 })));
    if (block) {
      stack.push({ kind: 'break', parent });
    }
  }
  while (reshaped && target.firstChild !== null && isBreak(target.firstChild)) {
    target.firstChild.remove();
  }
  while (reshaped && target.lastChild !== null && isBreak(target.lastChild)) {
    target.lastChild.remove();
  }
  return { html: target.innerHTML, reshaped };
}

function isElement(node: Node): node is Element {
  return node.nodeType === 1;
}

function isBreak(node: Node): boolean {
  return isElement(node) && node.localName === 'br';
}

function copyAttributes(source: Element, copy: Element): boolean {
  let dropped = false;
  for (const attribute of Array.from(source.attributes)) {
    const link = source.localName === 'a' && LINK_ATTRIBUTES.has(attribute.name);
    const kept = KEPT_ATTRIBUTES.has(attribute.name) || (link && (attribute.name !== 'href' || safeHTMLLink(attribute.value)));
    if (kept) {
      copy.setAttribute(attribute.name, attribute.value);
    } else {
      dropped = true;
    }
  }
  return dropped;
}
