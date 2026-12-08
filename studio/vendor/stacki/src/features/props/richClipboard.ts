import { assert } from '../../../shared/core/assert';
import { LIMITS } from '../../../shared/core/limits';
import { toArray, toRecord } from '../../../shared/core/record';
import type { Attr } from '../../../shared/page/pageNode';
import { INLINE_TAGS, type InlineNode } from './richContentModel';

export const RICH_CLIPBOARD_TYPE = 'application/x-stacki-inline+json';
const RICH_CLIPBOARD_FORMAT = 'stacki-inline';
const RICH_CLIPBOARD_VERSION = 1;

export const RICH_CLIPBOARD_LIMITS = {
  payloadCharsMax: 1_048_576,
  nodesMax: 4096,
  depthMax: 16,
  valueCharsMax: 65_536,
} as const satisfies Record<string, number>;

const ATTRIBUTES: ReadonlySet<string> = new Set(['href', 'class', 'target', 'rel']);
const URL_SCHEMES: ReadonlySet<string> = new Set(['http', 'https', 'mailto', 'tel']);
const URL_SCHEME_PATTERN = /^\s*([a-z][a-z0-9+.-]*):/i;
const EXPRESSION_PATTERN = /^\{[^{}]*\}$/;

export function richClipboardPayload(nodes: readonly InlineNode[]): string | undefined {
  assert(nodes.length <= LIMITS.treeNodesMax, 'richClipboardPayload: the nodes are bounded');
  const payload = JSON.stringify({ format: RICH_CLIPBOARD_FORMAT, version: RICH_CLIPBOARD_VERSION, nodes: nodes.map(withoutPreview) });
  if (payload.length <= RICH_CLIPBOARD_LIMITS.payloadCharsMax) {
    return payload;
  }
  return undefined;
}

export function parseRichClipboard(raw: string): readonly InlineNode[] | undefined {
  if (raw.length === 0) {
    return undefined;
  }
  if (raw.length > RICH_CLIPBOARD_LIMITS.payloadCharsMax) {
    return undefined;
  }
  let input: unknown;
  try {
    input = JSON.parse(raw);
  } catch {
    return undefined;
  }
  const record = toRecord(input);
  if (record === undefined) {
    return undefined;
  }
  if (record['format'] !== RICH_CLIPBOARD_FORMAT) {
    return undefined;
  }
  if (record['version'] !== RICH_CLIPBOARD_VERSION) {
    return undefined;
  }
  const budget = new NodeBudget(RICH_CLIPBOARD_LIMITS.nodesMax);
  const nodes = parseNodes(record['nodes'], budget, 0);
  assert(budget.left() >= 0, 'parseRichClipboard: the node budget is never overdrawn');
  return nodes;
}

class NodeBudget {
  private remaining: number;
  constructor(limit: number) {
    assert(Number.isSafeInteger(limit), 'NodeBudget: the limit is an integer');
    this.remaining = limit;
  }
  take(count: number): boolean {
    if (count <= this.remaining) {
      this.remaining -= count;
      return true;
    }
    return false;
  }
  left(): number {
    return this.remaining;
  }
}

function parseNodes(input: unknown, budget: NodeBudget, depth: number): InlineNode[] | undefined {
  if (depth > RICH_CLIPBOARD_LIMITS.depthMax) {
    return undefined;
  }
  const items = toArray(input);
  if (items === undefined) {
    return undefined;
  }
  if (!budget.take(items.length)) {
    return undefined;
  }
  const nodes: InlineNode[] = [];
  for (const item of items) {
    const node = parseNode(item, budget, depth);
    if (node === undefined) {
      return undefined;
    }
    nodes.push(node);
  }
  assert(nodes.length === items.length, 'parseNodes: every item became a node');
  return nodes;
}

function parseNode(input: unknown, budget: NodeBudget, depth: number): InlineNode | undefined {
  const record = toRecord(input);
  if (record === undefined) {
    return undefined;
  }
  const value = record['value'];
  switch (record['kind']) {
    case 'text':
      return typeof value === 'string' && value.length <= RICH_CLIPBOARD_LIMITS.valueCharsMax ? { kind: 'text', value } : undefined;
    case 'expr':
      return typeof value === 'string' && value.length <= RICH_CLIPBOARD_LIMITS.valueCharsMax && EXPRESSION_PATTERN.test(value)
        ? { kind: 'expr', value }
        : undefined;
    case 'element':
      return parseElement(record, budget, depth);
    default:
      return undefined;
  }
}

function parseElement(record: Record<string, unknown>, budget: NodeBudget, depth: number): InlineNode | undefined {
  const name = record['name'];
  if (typeof name !== 'string') {
    return undefined;
  }
  if (!INLINE_TAGS.has(name)) {
    return undefined;
  }
  const props = parseProps(record['props']);
  if (props === undefined) {
    return undefined;
  }
  if (name === 'br') {
    return record['children'] === undefined ? { kind: 'element', name, props, children: undefined } : undefined;
  }
  const children = parseNodes(record['children'], budget, depth + 1);
  if (children === undefined) {
    return undefined;
  }
  return { kind: 'element', name, props, children };
}

function parseProps(input: unknown): Readonly<Record<string, Attr>> | undefined {
  if (input === undefined) {
    return {};
  }
  const record = toRecord(input);
  if (record === undefined) {
    return undefined;
  }
  const parsed: [string, Attr][] = [];
  for (const [key, entry] of Object.entries(record)) {
    const attribute = parseAttribute(key, entry);
    if (attribute === undefined) {
      return undefined;
    }
    parsed.push([key, attribute]);
  }
  return Object.fromEntries(parsed);
}

function parseAttribute(key: string, input: unknown): Attr | undefined {
  if (!ATTRIBUTES.has(key)) {
    return undefined;
  }
  const record = toRecord(input);
  if (record === undefined) {
    return undefined;
  }
  const value = record['value'];
  if (record['type'] !== 'string') {
    return undefined;
  }
  if (typeof value !== 'string') {
    return undefined;
  }
  if (value.length > RICH_CLIPBOARD_LIMITS.valueCharsMax) {
    return undefined;
  }
  if (key === 'href') {
    const scheme = URL_SCHEME_PATTERN.exec(value)?.[1];
    if (scheme !== undefined && !URL_SCHEMES.has(scheme.toLowerCase())) {
      return undefined;
    }
  }
  return { type: 'string', value };
}

function withoutPreview(node: InlineNode): InlineNode {
  if (node.kind === 'expr') {
    return { kind: 'expr', value: node.value };
  }
  if (node.kind === 'element' && node.children !== undefined) {
    return { ...node, children: node.children.map(withoutPreview) };
  }
  return node;
}
