
import { textValue } from '../../shared/page/htmlText';
import { assert } from '../../shared/core/assert';
import { LIMITS } from '../../shared/core/limits';
import type { ParserNode, MapNode, CondNode, FunctionNode, ParsedTemplate } from './astroParserTypes';
import { VOID_ELEMENTS, RAW_ELEMENTS, makeId, assignPathIds, tagFields, required } from './astroAttrs';
import {
  findMatchingBrace,
  findMatchingParen,
  normalizeHead,
  dedentHead,
  readBlockLoop,
  topLevelOps,
  NOT_YET_FOUND,
  nextDelimiters,
  findMatchingClose,
  findMatchingFragmentClose,
} from './astroScan';
import {
  makeBranch,
  branchIsMarkup,
  exprBranch,
  parseState,
  bail,
  type TemplateTagResult,
  parseTemplateAt,
  type TemplateTagOpen,
  type PairedTagOpen,
  parseTemplateWithinBounds,
} from './astroParseState';
import { isInlineRun } from './astroSerialize';
import { scanTag } from './astroTag';
import { callbackParts, readMapSyntax, type CallbackCondition, type MapSyntax } from './astroMapSyntax';
import { splitMapTail } from './astroMapTail';
import { readFunctionSyntax, type FunctionHoleKind } from './astroFunctionSyntax';

function tryParseMap(exprText: string, base: number | undefined = undefined): MapNode | undefined {
  return tryParseMapWithTail(exprText, base) ?? tryParseMapCall(exprText, base);
}

function tryParseMapWithTail(exprText: string, base: number | undefined): MapNode | undefined {
  const split = splitMapTail(exprText.slice(1, -1));
  if (split === undefined) {
    return undefined;
  }
  assert('{' + split.core + split.tail + '}' === exprText, 'A loop and its tail are the whole expression');
  const count = parseState.nodes;
  const previousBail = parseState.lastBail;
  const node = tryParseMapCall('{' + split.core + '}', base);
  if (node === undefined || node.children.length === 0) {
    parseState.nodes = count;
    parseState.lastBail = previousBail;
    return undefined;
  }
  node.tail = split.tail;
  return node;
}

function tryParseMapCall(exprText: string, base: number | undefined = undefined): MapNode | undefined {
  const inner = exprText.slice(1, -1);
  const syntax = readMapSyntax(inner);
  if (!syntax) {
    return undefined;
  }
  const inBase = base === undefined ? undefined : base + 1;
  return parseMapEmpty(syntax) || parseMapSimple(inner, syntax, inBase) || parseMapCallback(inner, syntax, inBase);
}

function parseMapEmpty(syntax: MapSyntax): MapNode | undefined {
  const [part] = syntax.parts;
  if (syntax.markup.length !== 0 || syntax.parts.length !== 1 || part === undefined) {
    return undefined;
  }
  if (!/^\(?\s*null\s*\)\s*\)\s*\}?\s*$/.test(part)) {
    return undefined;
  }
  return { id: makeId(), kind: 'map', head: normalizeHead(syntax.head), headSource: syntax.head, children: [] };
}

function parseMapSimple(inner: string, syntax: MapSyntax, base: number | undefined) {
  switch (syntax.form) {
    case 'conditional':
      return tryParseConditionalMap(inner, base);
    case 'markup':
      return tryParseConciseMap(inner, base) || tryParseBareMap(inner, base);
    case 'block':
      return syntax.markup.length === 1 ? tryParseBlockMap(inner, base) : undefined;
    case 'general':
      return undefined;
    default: {
      const exhaustive: never = syntax.form;
      return exhaustive;
    }
  }
}

function parseMapCallback(inner: string, syntax: MapSyntax, base: number | undefined): MapNode | undefined {
  const conditional = syntax.conditions.length === 0 ? undefined : parseMapCallbackHoles(inner, syntax, base, syntax.conditions);
  return conditional ?? parseMapCallbackHoles(inner, syntax, base, []);
}

function parseMapCallbackHoles(inner: string, syntax: MapSyntax, base: number | undefined, conditions: readonly CallbackCondition[]): MapNode | undefined {
  const roots = syntax.markup.filter((root) => !conditions.some((condition) => condition.span.start <= root.start && root.end <= condition.span.end));
  const holes = [...roots.map((span) => ({ span, condition: undefined })), ...conditions.map((condition) => ({ span: condition.span, condition }))].sort(
    (left, right) => left.span.start - right.span.start,
  );
  const children: ParserNode[] = [];
  const count = parseState.nodes;
  const previousBail = parseState.lastBail;
  for (const hole of holes) {
    const at = base === undefined ? undefined : base + hole.span.start;
    const child = hole.condition === undefined ? callbackRoot(inner.slice(hole.span.start, hole.span.end), at) : callbackCondition(inner, hole.condition, base);
    if (child === undefined) {
      parseState.nodes = count;
      parseState.lastBail = previousBail;
      return undefined;
    }
    children.push(child);
  }
  const parts =
    conditions.length === 0
      ? syntax.parts
      : callbackParts(
          inner,
          syntax.bodyStart,
          holes.map((hole) => hole.span),
        );
  assert(parts.length === children.length + 1, 'Callback code surrounds each markup root');
  return {
    id: makeId(),
    kind: 'map',
    head: normalizeHead(syntax.head),
    headSource: syntax.head,
    bodyParts: parts,
    children,
  };
}

function callbackRoot(text: string, at: number | undefined): ParserNode | undefined {
  const parsed = parseTemplate(text, at);
  return parsed.clean && parsed.nodes.length === 1 ? parsed.nodes[0] : undefined;
}

function callbackCondition(inner: string, condition: CallbackCondition, base: number | undefined): CondNode | undefined {
  const at = (offset: number): number | undefined => (base === undefined ? undefined : base + offset);
  const text = inner.slice(condition.span.start, condition.span.end);
  switch (condition.kind) {
    case 'expression': {
      const start = at(condition.span.start);
      const node = tryParseCond(`{${text}}`, start === undefined ? undefined : start - 1);
      if (node !== undefined && start !== undefined) {
        node.start = start;
        node.end = start + text.length;
      }
      if (node !== undefined) {
        node.source = text;
      }
      return node;
    }
    case 'guard':
      return guardNode(inner, condition, at);
    default: {
      const exhaustive: never = condition;
      return exhaustive;
    }
  }
}

function guardNode(inner: string, guard: Extract<CallbackCondition, { kind: 'guard' }>, at: (offset: number) => number | undefined): CondNode | undefined {
  const earlyRaw = inner.slice(guard.early.start, guard.early.end);
  const finalRaw = inner.slice(guard.final.start, guard.final.end);
  let thenKids = branchNodes(earlyRaw, at(guard.early.start));
  let elseKids = branchNodes(finalRaw, at(guard.final.start));
  if (thenKids && !elseKids && branchIsMarkup(thenKids)) {
    elseKids = exprBranch(finalRaw, at(guard.final.start));
  } else if (elseKids && !thenKids && branchIsMarkup(elseKids)) {
    thenKids = exprBranch(earlyRaw, at(guard.early.start));
  }
  if (!thenKids || !elseKids) {
    return undefined;
  }
  if (!branchIsMarkup(thenKids) && !branchIsMarkup(elseKids)) {
    return undefined;
  }
  const lineStart = inner.lastIndexOf('\n', guard.span.start - 1) + 1;
  const ifIndent = (inner.slice(lineStart, guard.span.start).match(/^[ \t]*/) ?? [''])[0];
  const gap = inner
    .slice(guard.early.end, guard.final.start)
    .split('\n')
    .map((line, index) => (index > 0 && line.startsWith(ifIndent) ? line.slice(ifIndent.length) : line))
    .join('\n');
  const node: CondNode = {
    id: makeId(),
    kind: 'cond',
    op: '?',
    test: inner.slice(guard.test.start, guard.test.end),
    guard: { open: inner.slice(guard.span.start, guard.test.start), middle: inner.slice(guard.test.end, guard.early.start), gap },
    children: [makeBranch('then', thenKids, earlyRaw, at(guard.early.start)), makeBranch('else', elseKids, finalRaw, at(guard.final.start))],
    source: inner.slice(guard.span.start, guard.span.end),
  };
  const start = at(guard.span.start);
  if (start !== undefined) {
    node.start = start;
    node.end = start + (guard.span.end - guard.span.start);
  }
  return node;
}

function tryParseConditionalMap(inner: string, base: number | undefined = undefined): MapNode | undefined {
  const arrow = inner.match(/^([\s\S]*?\.map\(\s*(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>\s*)/);
  if (!arrow) {
    return undefined;
  }
  const headRaw = required(arrow[1], 'Conditional loop header capture');
  const mapOpen = headRaw.lastIndexOf('.map(') + '.map'.length;
  const mapClose = findMatchingParen(inner, mapOpen);
  if (mapClose === -1 || inner.slice(mapClose + 1).trim()) {
    return undefined;
  }
  const body = inner.slice(headRaw.length, mapClose).replace(/,\s*$/, '');
  const child = conditionalMapBody(body, base === undefined ? undefined : base + headRaw.length);
  if (!child) {
    return undefined;
  }
  return {
    id: makeId(),
    kind: 'map',
    head: normalizeHead(headRaw + '('),
    children: [child],
  };
}

function conditionalMapBody(raw: string, base: number | undefined): CondNode | undefined {
  let text = raw.trim();
  let at = base === undefined ? undefined : base + (raw.length - raw.trimStart().length);
  while (text.startsWith('(') && findMatchingParen(text, 0) === text.length - 1) {
    const inner = text.slice(1, -1);
    const trimmed = inner.trimStart();
    if (at !== undefined) {
      at += 1 + (inner.length - trimmed.length);
    }
    text = trimmed.trimEnd();
  }
  if (text.startsWith('<')) {
    return undefined;
  }
  const count = parseState.nodes;
  const previousBail = parseState.lastBail;
  const child = parseCondSource(text, at);
  if (!child) {
    parseState.nodes = count;
    parseState.lastBail = previousBail;
    return undefined;
  }
  if (at !== undefined) {
    child.start = at;
    child.end = at + text.length;
  }
  return child;
}

function tryParseConciseMap(inner: string, base: number | undefined = undefined): MapNode | undefined {
  const arrow = inner.match(/^([\s\S]*?\.map\(\s*(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>\s*\()/);
  if (!arrow) {
    return undefined;
  }
  const headRaw = required(arrow[1], 'Loop header capture');
  const openIndex = arrow[0].length - 1;
  const closeIndex = findMatchingParen(inner, openIndex);
  if (closeIndex === -1) {
    return undefined;
  }
  if (!/^\s*\)\s*$/.test(inner.slice(closeIndex + 1))) {
    return undefined;
  }
  const body = inner.slice(openIndex + 1, closeIndex);
  if (!body.trimStart().startsWith('<')) {
    return undefined;
  }
  const parsed = parseTemplate(body, base === undefined ? undefined : base + openIndex + 1);
  if (!parsed.clean) {
    return undefined;
  }
  return {
    id: makeId(),
    kind: 'map',
    head: normalizeHead(headRaw),
    headSource: dedentHead(headRaw),
    ...unwrappedLoopBody(body, parsed.nodes),
  };
}

function unwrappedLoopBody(body: string, nodes: ParserNode[]): { children: ParserNode[]; fragment?: '<>' | 'Fragment' } {
  const significant = nodes.filter((node) => node.kind !== 'comment');
  const only = significant.length === 1 && nodes.length === 1 ? significant[0] : undefined;
  if (only === undefined || only.kind !== 'component' || only.name !== 'Fragment') {
    return { children: nodes };
  }
  if (Object.keys(only.props ?? {}).length > 0) {
    return { children: nodes };
  }
  const fragment = body.trimStart().startsWith('<>') ? '<>' : 'Fragment';
  const children = only.children ?? [];
  assert(children !== nodes, 'unwrappedLoopBody: the children are the wrapper’s own');
  return { children, fragment };
}

function tryParseBareMap(inner: string, base: number | undefined = undefined): MapNode | undefined {
  const arrow = inner.match(/^([\s\S]*?\.map\(\s*(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>\s*)</);
  if (!arrow) {
    return undefined;
  }
  const headRaw = required(arrow[1], 'Loop header capture');
  const mapOpen = headRaw.lastIndexOf('.map(') + '.map'.length;
  const mapClose = findMatchingParen(inner, mapOpen);
  if (mapClose === -1) {
    return undefined;
  }
  if (inner.slice(mapClose + 1).trim()) {
    return undefined;
  }
  const bareBody = inner.slice(headRaw.length, mapClose);
  const parsed = parseTemplate(bareBody, base === undefined ? undefined : base + headRaw.length);
  if (!parsed.clean) {
    return undefined;
  }
  return {
    id: makeId(),
    kind: 'map',
    head: normalizeHead(headRaw + '('),
    bare: true,
    ...unwrappedLoopBody(bareBody, parsed.nodes),
  };
}

function tryParseBlockMap(inner: string, base: number | undefined = undefined): MapNode | undefined {
  const loop = readBlockLoop(inner);
  if (!loop) {
    return undefined;
  }
  const parsed = parseTemplate(loop.markup, base === undefined ? undefined : base + loop.markupAt);
  if (!parsed.clean) {
    return undefined;
  }
  return {
    id: makeId(),
    kind: 'map',
    head: normalizeHead(loop.headRaw + '('),
    body: [...loop.body],
    ...unwrappedLoopBody(loop.markup, parsed.nodes),
  };
}

function branchNodes(raw: string, base: number | undefined = undefined): ParserNode[] | undefined {
  const text = String(raw);
  let expression = text.trimStart();
  let at = base === undefined ? undefined : base + (text.length - expression.length);
  expression = expression.trimEnd();
  while (expression.startsWith('(') && findMatchingParen(expression, 0) === expression.length - 1) {
    const inner = expression.slice(1, -1);
    const trimmed = inner.trimStart();
    if (at !== undefined) {
      at += 1 + (inner.length - trimmed.length);
    }
    expression = trimmed.trimEnd();
  }
  if (expression === '' || /^(null|undefined|false|''|"")$/.test(expression)) {
    return [];
  }
  if (expression.startsWith('<')) {
    const saved = parseState.lastBail;
    const parsed = parseTemplate(expression, at);
    if (parsed.clean) {
      return parsed.nodes;
    }
    parseState.lastBail = saved;
    return undefined;
  }
  const nested = parseCondSource(expression, at) ?? tryParseFunction(`{${expression}}`, at === undefined ? undefined : at - 1);
  if (nested && at !== undefined) {
    nested.start = at;
    nested.end = at + expression.length;
  }
  return nested ? [nested] : undefined;
}

function parseCondSource(source: string, base: number | undefined = undefined): CondNode | undefined {
  if (parseState.conditions >= LIMITS.treeDepthMax) {
    return undefined;
  }
  parseState.conditions++;
  try {
    return parseCondSourceBody(source, base);
  } finally {
    parseState.conditions--;
    assert(parseState.conditions >= 0, 'Conditional recursion unwinds to its caller');
  }
}

function parseCondSourceBody(source: string, base: number | undefined): CondNode | undefined {
  const raw = String(source);
  const text = raw.trim();
  if (!text) {
    return undefined;
  }
  const from = base === undefined ? undefined : base + (raw.length - raw.trimStart().length);
  const ops = topLevelOps(text);
  const ternary = ops.find((operator) => operator.op === '?');
  if (ternary) {
    const colon = ops.find((operator) => operator.op === ':' && operator.at > ternary.at);
    if (!colon) {
      return undefined;
    }
    const test = text.slice(0, ternary.at).trim();
    if (!test) {
      return undefined;
    }
    const thenRaw = text.slice(ternary.at + 1, colon.at);
    const elseRaw = text.slice(colon.at + 1);
    let thenKids = branchNodes(thenRaw, from === undefined ? undefined : from + ternary.at + 1);
    let elseKids = branchNodes(elseRaw, from === undefined ? undefined : from + colon.at + 1);
    if (thenKids && !elseKids && branchIsMarkup(thenKids)) {
      elseKids = exprBranch(elseRaw, from === undefined ? undefined : from + colon.at + 1);
    } else if (elseKids && !thenKids && branchIsMarkup(elseKids)) {
      thenKids = exprBranch(thenRaw, from === undefined ? undefined : from + ternary.at + 1);
    }
    if (!thenKids || !elseKids) {
      return undefined;
    }
    return {
      id: makeId(),
      kind: 'cond',
      op: '?',
      test,
      children: [
        makeBranch('then', thenKids, thenRaw, from === undefined ? undefined : from + ternary.at + 1),
        makeBranch('else', elseKids, elseRaw, from === undefined ? undefined : from + colon.at + 1),
      ],
    };
  }
  const ands = ops.filter((operator) => operator.op === '&&');
  const and = ands[ands.length - 1];
  if (!and) {
    return undefined;
  }
  const test = text.slice(0, and.at).trim();
  if (!test) {
    return undefined;
  }
  const thenRaw = text.slice(and.at + 2);
  const thenAt = from === undefined ? undefined : from + and.at + 2;
  const kids = branchNodes(thenRaw, thenAt);
  if (!kids || !kids.length) {
    return undefined;
  }
  return {
    id: makeId(),
    kind: 'cond',
    op: '&&',
    test,
    children: [makeBranch('then', kids, thenRaw, thenAt)],
  };
}

function tryParseMapWithSource(exprText: string, base: number | undefined = undefined): MapNode | undefined {
  const node = tryParseMap(exprText, base);
  if (node) {
    node.source = exprText;
  }
  return node;
}

function tryParseCond(exprText: string, base: number | undefined = undefined): CondNode | undefined {
  const node = parseCondSource(exprText.slice(1, -1), base === undefined ? undefined : base + 1);
  if (node) {
    node.source = exprText;
  }
  return node;
}

export function parseTemplate(template: string, base: number | undefined = undefined): ParsedTemplate {
  if (typeof template !== 'string') {
    return bail([], '', 0, 'a non-string template');
  }
  if (template.length > LIMITS.ipcFieldCharsMax) {
    return bail([], '', 0, 'a template exceeding the source limit');
  }
  if (parseState.depth > LIMITS.treeDepthMax) {
    return bail([], template, 0, 'markup exceeding the nesting limit');
  }
  if (parseState.depth === 0) {
    parseState.nodes = 0;
  }
  parseState.depth++;
  try {
    const result = parseTemplateBody(template, base);
    if (parseState.depth === 1 && result.clean && !parseTemplateWithinBounds(result.nodes)) {
      return bail([], template, 0, 'markup exceeding the tree limits');
    }
    if (parseState.depth === 1) {
      assignPathIds(result.nodes, '', 0);
    }
    return result;
  } finally {
    parseState.depth--;
    assert(parseState.depth >= 0, 'Template recursion unwinds to its caller');
  }
}

function parseTemplateBody(template: string, base: number | undefined): ParsedTemplate {
  const root = new TemplateFrame(template, base, undefined);
  const stack: TemplateFrame[] = [root];
  let opened = 0;
  try {
    const turnsMax = template.length * 2 + 2;
    for (let turn = 0; turn < turnsMax; turn++) {
      const frame = required(stack[stack.length - 1], 'A template frame is open while the parse runs');
      const stop = frame.advance();
      switch (stop.kind) {
        case 'bail': {
          bail([], frame.template, stop.at, stop.what);
          return { nodes: root.partial(), clean: false };
        }
        case 'open': {
          if (parseState.depth > LIMITS.treeDepthMax) {
            bail([], stop.inner, 0, 'markup exceeding the nesting limit');
            return { nodes: root.partial(), clean: false };
          }
          parseState.depth++;
          opened++;
          stack.push(new TemplateFrame(stop.inner, stop.open.base === undefined ? undefined : stop.open.base + stop.open.afterOpen, stop));
          break;
        }
        case 'done': {
          const finished = frame.finish();
          if (frame.paired === undefined) {
            assert(stack.length === 1, 'Only the template itself has no paired tag');
            return { nodes: finished.nodes, clean: true, trailingBlank: finished.trailingBlank };
          }
          stack.pop();
          parseState.depth--;
          opened--;
          const parent = required(stack[stack.length - 1], 'A paired tag has the frame it was read in');
          const closed = parseTemplateTagClose(frame.paired, finished.nodes, finished.trailingBlank);
          parent.placeClosed(closed.node, closed.end);
          break;
        }
        default: {
          const exhaustive: never = stop;
          return exhaustive;
        }
      }
    }
    throw new Error(`Assertion failed: the template parse ended within ${turnsMax} turns`);
  } finally {
    parseState.depth -= opened;
    assert(parseState.depth >= 0, 'Template frames unwind to their caller');
  }
}

type TemplateFrameStop = { readonly kind: 'done' } | { readonly kind: 'bail'; readonly at: number; readonly what: string } | PairedTagOpen;

class TemplateFrame {
  private readonly nodes: ParserNode[] = [];
  private readonly gaps: { readonly index: number; readonly from: number; readonly to: number }[] = [];
  private pendingBlank = 0;
  private position = 0;
  private found = NOT_YET_FOUND;
  private finished = false;

  constructor(
    readonly template: string,
    readonly base: number | undefined,
    readonly paired: PairedTagOpen | undefined,
  ) {}

  advance(): TemplateFrameStop {
    assert(!this.finished, 'A finished frame reads no further');
    const { template, base } = this;
    const at = (node: ParserNode, from: number, to: number): ParserNode => parseTemplateAt(node, base, from, to);
    while (this.position < template.length) {
      if (parseState.nodes >= LIMITS.treeNodesMax) {
        return { kind: 'bail', at: this.position, what: 'markup exceeding the node limit' };
      }
      const position = this.position;
      this.found = nextDelimiters(template, position, this.found);
      const { lt, br, next } = this.found;

      const textEnd = next === -1 ? template.length : next;
      const text = template.slice(position, textEnd);
      if (!text.trim() && text) {
        const breaks = (text.match(/\n/g) || []).length;
        if (breaks > 1) {
          this.pendingBlank = Math.max(this.pendingBlank, breaks - 1);
        }
        if (this.nodes.length) {
          this.gaps.push({ index: this.nodes.length, from: position, to: textEnd });
        }
      }
      if (text.trim()) {
        const node: ParserNode = { id: makeId(), kind: 'text', value: textValue(text) };
        if (text.includes('\n') || /&[#a-zA-Z]/.test(text)) {
          node.source = text;
        }
        this.emit(at(node, position, textEnd));
      }
      if (next === -1) {
        this.position = template.length;
        break;
      }

      if (next === br && (lt === -1 || br < lt)) {
        const close = findMatchingBrace(template, br);
        if (close === -1) {
          return { kind: 'bail', at: br, what: 'an unclosed { … } expression' };
        }
        const exprText = template.slice(br, close + 1);
        const node = parseTemplateExpression(exprText, base === undefined ? undefined : base + br);
        this.emit(at(node, br, close + 1));
        this.position = close + 1;
        continue;
      }

      const tag = parseTemplateMarkup(template, lt, base);
      switch (tag.kind) {
        case 'bail':
          return { kind: 'bail', at: lt, what: tag.what };
        case 'open':
          return tag;
        case 'tag':
          this.emit(tag.node);
          assert(tag.end > position, 'A tag moves the parse forward');
          this.position = tag.end;
          break;
        default: {
          const exhaustive: never = tag;
          return exhaustive;
        }
      }
    }
    return { kind: 'done' };
  }

  placeClosed(node: ParserNode, end: number): void {
    assert(!this.finished, 'A finished frame takes no more nodes');
    assert(end > this.position, 'A closed tag moves its frame forward');
    this.emit(node);
    this.position = end;
  }

  finish(): { readonly nodes: ParserNode[]; readonly trailingBlank: number } {
    assert(!this.finished, 'A frame finishes once');
    assert(this.position >= this.template.length, 'A frame finishes at the end of its template');
    this.finished = true;
    parseTemplateGaps(this.nodes, this.gaps, this.base);
    return { nodes: this.nodes, trailingBlank: this.pendingBlank };
  }

  partial(): ParserNode[] {
    return [...this.nodes];
  }

  private emit(node: ParserNode): void {
    const placed = this.pendingBlank ? { ...node, blankBefore: this.pendingBlank } : node;
    this.pendingBlank = 0;
    this.nodes.push(placed);
    parseState.nodes++;
  }
}

function parseTemplateTag(template: string, lt: number, base: number | undefined): TemplateTagResult {
  const shorthand = template.startsWith('<>', lt);
  const match = shorthand ? { full: '<>', name: 'Fragment', attrs: '', selfClose: '' } : scanTag(template, lt);
  if (!match) {
    return { kind: 'bail', what: 'a stray < or unclosed tag attribute' };
  }
  const { full, name, attrs, selfClose } = match;
  const attributes = tagFields(attrs, base === undefined || shorthand ? undefined : base + lt + 1 + name.length);
  if (attributes.problem !== undefined) {
    return { kind: 'bail', what: attributes.problem };
  }
  const { fields } = attributes;
  const isComponent = /^[A-Z]/.test(name);
  const kind = isComponent ? 'component' : 'element';
  const afterOpen = lt + full.length;

  if (selfClose === '/' || (!isComponent && VOID_ELEMENTS.has(name.toLowerCase()))) {
    return {
      kind: 'tag',
      node: parseTemplateAt(
        {
          id: makeId(),
          kind,
          name,
          ...fields,
          ...(selfClose === '/' && !/\s\/>$/.test(full) ? { tightClose: true } : {}),
          ...(selfClose !== '/' ? { openVoid: true } : {}),
          children: undefined,
        },
        base,
        lt,
        afterOpen,
      ),
      end: afterOpen,
    };
  }

  if (!isComponent && RAW_ELEMENTS.has(name.toLowerCase())) {
    const close = template.indexOf(`</${name}`, afterOpen);
    if (close === -1) {
      return { kind: 'bail', what: `an unclosed <${name}> block` };
    }
    const closeEnd = template.indexOf('>', close);
    if (closeEnd === -1) {
      return { kind: 'bail', what: `an unclosed <${name}> block` };
    }
    return {
      kind: 'tag',
      node: parseTemplateAt(
        {
          id: makeId(),
          kind: 'raw',
          name,
          ...fields,
          inner: template.slice(afterOpen, close),
        },
        base,
        lt,
        closeEnd + 1,
      ),
      end: closeEnd + 1,
    };
  }

  return parseTemplateTagPaired({ template, lt, base, name, attrs, fields, afterOpen, shorthand, kind });
}

function parseTemplateExpression(exprText: string, base: number | undefined): ParserNode {
  const jsxComment = exprText.match(/^\{\s*\/\*([\s\S]*?)\*\/\s*\}$/);
  if (jsxComment) {
    return {
      id: makeId(),
      kind: 'comment',
      value: required(jsxComment[1], 'JSX comment capture'),
      jsx: true,
    };
  }
  const structural = tryParseMapWithSource(exprText, base) || tryParseCond(exprText, base) || tryParseFunction(exprText, base);
  return structural || { id: makeId(), kind: 'expr', value: exprText };
}

function tryParseFunction(exprText: string, base: number | undefined): FunctionNode | undefined {
  assert(exprText.startsWith('{'), 'tryParseFunction: an expression is read with its braces');
  assert(exprText.endsWith('}'), 'tryParseFunction: an expression is read with its braces');
  const inner = exprText.slice(1, -1);
  const syntax = readFunctionSyntax(inner);
  if (syntax === undefined) {
    return undefined;
  }
  const count = parseState.nodes;
  const previousBail = parseState.lastBail;
  const children: ParserNode[] = [];
  const parts: string[] = [];
  let position = 0;
  for (const hole of syntax.holes) {
    const child = functionHoleNode(inner.slice(hole.start, hole.end), hole.kind, base === undefined ? undefined : base + 1 + hole.start);
    if (child === undefined) {
      parseState.nodes = count;
      parseState.lastBail = previousBail;
      return undefined;
    }
    children.push(child);
    parts.push(inner.slice(position, hole.start));
    position = hole.end;
  }
  parts.push(inner.slice(position));
  parts[0] = '{' + required(parts[0], 'A function has code before its first piece of markup');
  parts[parts.length - 1] = required(parts[parts.length - 1], 'A function has code after its last piece of markup') + '}';
  assert(parts.length === children.length + 1, 'tryParseFunction: code surrounds each piece of markup');
  return { id: makeId(), kind: 'function', parts, children, source: exprText };
}

function functionHoleNode(text: string, kind: FunctionHoleKind, at: number | undefined): ParserNode | undefined {
  switch (kind) {
    case 'markup': {
      const parsed = parseTemplate(text, at);
      return parsed.clean && parsed.nodes.length === 1 ? parsed.nodes[0] : undefined;
    }
    case 'expression': {
      const node = parseTemplateExpression(`{${text}}`, at === undefined ? undefined : at - 1);
      if (node.kind !== 'map' && node.kind !== 'cond' && node.kind !== 'function') {
        return undefined;
      }
      return at === undefined ? node : { ...node, start: at, end: at + text.length };
    }
    default: {
      const exhaustive: never = kind;
      return exhaustive;
    }
  }
}

function parseTemplateMarkup(template: string, lt: number, base: number | undefined): TemplateTagResult {
  if (template.startsWith('<!--', lt)) {
    const end = template.indexOf('-->', lt + 4);
    if (end === -1) {
      return { kind: 'bail', what: 'an unclosed <!-- comment' };
    }
    return {
      kind: 'tag',
      end: end + 3,
      node: parseTemplateAt(
        {
          id: makeId(),
          kind: 'comment',
          value: template.slice(lt + 4, end),
        },
        base,
        lt,
        end + 3,
      ),
    };
  }
  if (/^<!doctype/i.test(template.slice(lt))) {
    const end = template.indexOf('>', lt);
    if (end === -1) {
      return { kind: 'bail', what: 'an unclosed <!doctype>' };
    }
    return {
      kind: 'tag',
      end: end + 1,
      node: parseTemplateAt(
        {
          id: makeId(),
          kind: 'raw-line',
          value: template.slice(lt, end + 1),
        },
        base,
        lt,
        end + 1,
      ),
    };
  }
  return parseTemplateTag(template, lt, base);
}

function parseTemplateGaps(
  nodes: ParserNode[],
  gaps: readonly { readonly index: number; readonly from: number; readonly to: number }[],
  base: number | undefined,
): void {
  if (gaps.length && isInlineRun(nodes, 0)) {
    for (let i = gaps.length - 1; i >= 0; i--) {
      const gap = required(gaps[i], 'Inline gap index is in bounds');
      if (gap.index >= nodes.length) {
        continue;
      }
      const space: ParserNode = { id: makeId(), kind: 'text', value: ' ' };
      nodes.splice(gap.index, 0, parseTemplateAt(space, base, gap.from, gap.to));
    }
  }
}
function parseTemplateTagPaired(open: TemplateTagOpen): TemplateTagResult {
  const { template, name, afterOpen, shorthand } = open;
  const closeIndex = shorthand ? findMatchingFragmentClose(template, afterOpen) : findMatchingClose(template, afterOpen, name);
  if (closeIndex === -1) {
    return { kind: 'bail', what: `an unclosed <${shorthand ? '' : name}> tag` };
  }
  assert(closeIndex >= afterOpen, 'A closing tag follows its opening tag');
  return { kind: 'open', open, closeIndex, inner: template.slice(afterOpen, closeIndex) };
}

function parseTemplateTagClose(paired: PairedTagOpen, children: ParserNode[], trailingBlank: number): { readonly node: ParserNode; readonly end: number } {
  const { open, closeIndex, inner } = paired;
  const { template, lt, base, name, fields, shorthand, kind } = open;
  const source = inner.includes('\n') && (isInlineRun(children, 0) || children.length === 0) ? inner : undefined;
  const blankAfter = trailingBlank;
  const closeEnd = template.indexOf('>', closeIndex) + 1;
  const closeText = template.slice(closeIndex, closeEnd);
  return {
    node: parseTemplateAt(
      {
        id: makeId(),
        kind,
        name,
        ...(shorthand ? { shorthand: true } : {}),
        ...(source === undefined ? {} : { source }),
        ...(blankAfter ? { blankAfter } : {}),
        ...fields,
        ...(closeText.includes('\n') ? { closeSource: closeText } : {}),
        children,
      },
      base,
      lt,
      closeEnd,
    ),
    end: closeEnd,
  };
}
