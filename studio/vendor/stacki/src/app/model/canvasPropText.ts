
import type { CanvasBoundText, CanvasTextEdit } from '../../features/preview/canvasTextSource';
import type { CanvasTextDocument } from '../../features/preview/useCanvasText';
import { CANVAS_TEXT_LIMIT } from '../../../shared/properties/canvasText';
import type { Attr, ImportDecl } from '../../../shared/page/pageNode';
import type { ScanComponent } from '../../../shared/properties/projectScan';
import { assert } from '../../../shared/core/assert';
import { componentReference } from './componentReference';
import { canvasSpreadProp, instanceSpreads } from './canvasPropSpread';
import type { AttributePlacement } from '../../../shared/engine/intent';
import type { BoundCollectionProps, BoundPropText } from './canvasBoundText';
import { leavesCopiesOut, loopCombinations, type ListCounter, type LoopHead } from './canvasBoundSites';
import { boundLoopOf, expressionInLoops, parseBoundPath, type BoundTextBlock } from '../../editor/boundText';
import {
  REPEATS,
  SITES_MAX,
  childrenOf,
  isInstance,
  propSiteReader,
  type InstanceNode,
  type PropNode,
  type PropSiteContext,
  type PropTextSite,
} from './canvasPropSites';
import { domToNodes, isInlineOnly, nodesToHtml } from '../../features/props/richContentModel';
import type { InlineNode } from '../../features/props/richContentModel';
import { formatInlineSelection, inlineStatesAt, inlineWithValue } from './canvasTextFormat';

export { propName, type ComponentSource } from './canvasPropSites';

export interface PropTextContext extends PropSiteContext {
  readonly label: string;
  readonly file: string;
  readonly nodes: readonly PropNode[];
  readonly imports: readonly ImportDecl[];
  readonly frontmatter?: string | undefined;
  readonly setProp: (nodeId: string, prop: string, value: Attr, placement?: AttributePlacement) => void;
  readonly bound?: ((expression: string) => Promise<BoundPropText | undefined>) | undefined;
  readonly boundList?: ListCounter | undefined;
  readonly boundCollection?: ((loops: readonly LoopHead[], expression: string) => Promise<BoundCollectionProps | undefined>) | undefined;
}

const INSTANCES_MAX = 4_000;
const EDITS_MAX = 1_000;

export async function canvasPropEdits(document: CanvasTextDocument, context: PropTextContext): Promise<CanvasTextEdit[]> {
  const sites = propSiteReader(context);
  const edits: CanvasTextEdit[] = [];
  for (const { instance, repeated, loops, ordered } of pageInstances(context.nodes).slice(0, INSTANCES_MAX)) {
    if (edits.length >= EDITS_MAX) {
      break;
    }
    const component = componentReference({
      name: instance.name,
      project: context.projectPath,
      file: context.file,
      imports: context.imports,
      components: context.components,
    });
    const scope = document.pathFor(instance.id);
    if (!component || component.origin?.kind === 'package' || !scope) {
      continue;
    }
    const spreads = instanceSpreads(instance, context);
    for (const site of await sites(component)) {
      const spread = canvasSpreadProp(spreads, site.prop, { repeated });
      if (spread.kind === 'unknown') {
        continue;
      }
      if (site.derived !== undefined) {
        edits.push(boundPropEdit({ instance, site, followed: derivedText(site.derived), scope, label: context.label }));
        continue;
      }
      if (repeated) {
        edits.push(...(await loopedEdits({ instance, site, loops, ordered, scope, context })));
        continue;
      }
      const followed = spread.kind === 'words' ? undefined : await followedBinding(instance, site, context);
      if (followed !== undefined) {
        edits.push(boundPropEdit({ instance, site, followed, scope, label: context.label }));
        continue;
      }
      const value = spread.kind === 'words' ? (usable(spread.value) ? spread.value : undefined) : shownValue(instance, component, site.prop);
      if (value === undefined) {
        continue;
      }
      const shown = { instance, site, value, scope, setProp: placedSetProp(context.setProp, spread.placement), label: context.label };
      edits.push(...(site.kind === 'text' ? [textEdit(shown, site)] : htmlEdits(shown, site)));
    }
  }
  assert(edits.length <= EDITS_MAX + SITES_MAX * 8, 'Prop text stays within its bounds');
  return edits;
}

function placedSetProp(setProp: PropTextContext['setProp'], placement: AttributePlacement | undefined): PropTextContext['setProp'] {
  return placement === undefined ? setProp : (nodeId, prop, value) => setProp(nodeId, prop, value, placement);
}

async function loopedEdits(looped: {
  readonly instance: InstanceNode;
  readonly site: PropTextSite;
  readonly loops: readonly LoopHead[] | undefined;
  readonly ordered: boolean;
  readonly scope: string;
  readonly context: PropTextContext;
}): Promise<CanvasTextEdit[]> {
  const { instance, site, loops, scope, context } = looped;
  const attr = 'props' in instance ? instance.props?.[site.prop] : undefined;
  if (attr?.type !== 'expr') {
    return [];
  }
  assert(attr.value.trim() !== '', 'An expression prop names its expression');
  const shown = { instance, site, scope, label: context.label };
  const refuse = (block: BoundTextBlock | undefined) => [boundPropEdit({ ...shown, followed: blockedLoopText(attr.value, block) })];
  const parsed = parseBoundPath(attr.value);
  if (loops === undefined || context.bound === undefined || context.boundList === undefined || parsed === undefined) {
    return refuse(undefined);
  }
  if (!loops.some((loop) => loop.item === parsed.root)) {
    const followed = await followedBinding(instance, site, context);
    return followed === undefined ? refuse(undefined) : [boundPropEdit({ ...shown, followed })];
  }
  const collected = await context.boundCollection?.(loops, attr.value);
  if (collected?.kind === 'duplicate') {
    return refuse({ reason: 'duplicate', file: collected.file, detail: 'Several entries print the same words.' });
  }
  if (collected?.kind === 'items') {
    const items = collected.items.map(({ suffix, followed }) => ({ suffix, followed: site.kind === 'html' ? htmlFollowed(followed) : followed }));
    const markup = items.find((item) => item.followed.bound.kind === 'blocked');
    if (markup?.followed.bound.kind === 'blocked') {
      return refuse(blockOf(markup.followed.bound));
    }
    return items.map(({ suffix, followed }) => {
      const edit = boundPropEdit({ ...shown, followed });
      return { ...edit, target: { ...edit.target, key: `${edit.target.key}${suffix}` } };
    });
  }
  const { combinations, failure } = await loopCombinations(context.boundList, loops, EDITS_MAX);
  if (combinations.length === 0) {
    return refuse(failure);
  }
  if (looped.ordered && failure === undefined && combinations.length < EDITS_MAX && loops.every((loop) => loop.exact)) {
    return orderedCopies({ ...shown, expression: attr.value, combinations, context });
  }
  const items: { readonly suffix: string; readonly followed: BoundPropText }[] = [];
  for (const combination of combinations) {
    const followed = await followedBinding(instance, site, context, expressionInLoops(attr.value, combination));
    if (followed === undefined || followed.bound.kind === 'blocked') {
      return refuse(followed?.bound.kind === 'blocked' ? blockOf(followed.bound) : failure);
    }
    items.push({ suffix: combination.map((loop) => `~${loop.index}`).join(''), followed });
  }
  const words = new Set(items.map((item) => item.followed.value.trim()));
  if (words.size < items.length) {
    return refuse({ reason: 'duplicate', file: '', detail: 'Several items print the same words.' });
  }
  assert(items.length > 0, 'A looped prop with a source offers an item');
  return items.map(({ suffix, followed }) => {
    const edit = boundPropEdit({ ...shown, followed });
    return { ...edit, target: { ...edit.target, key: `${edit.target.key}${suffix}` } };
  });
}

async function orderedCopies(copies: {
  readonly instance: InstanceNode;
  readonly site: PropTextSite;
  readonly scope: string;
  readonly label: string;
  readonly expression: string;
  readonly combinations: readonly (readonly { readonly item: string; readonly list: string; readonly index: number }[])[];
  readonly context: PropTextContext;
}): Promise<CanvasTextEdit[]> {
  const { instance, site, scope, label, expression, combinations, context } = copies;
  const followed: { readonly path: string; readonly suffix: string; readonly text: BoundPropText | undefined }[] = [];
  for (const combination of combinations) {
    const path = expressionInLoops(expression, combination);
    followed.push({ path, suffix: combination.map((loop) => `~${loop.index}`).join(''), text: await followedBinding(instance, site, context, path) });
  }
  const uses = new Map<string, number>();
  for (const { text } of followed) {
    if (text?.source !== undefined) {
      uses.set(text.source, (uses.get(text.source) ?? 0) + 1);
    }
  }
  const edits: CanvasTextEdit[] = [];
  for (const [index, { path, suffix, text }] of followed.entries()) {
    if (text === undefined) {
      continue;
    }
    const shared = text.source !== undefined && (uses.get(text.source) ?? 0) > 1;
    const result: BoundPropText = shared
      ? blockedLoopText(path, { reason: 'shared', file: text.bound.file, detail: 'Other items print this same value.' })
      : text;
    const edit = boundPropEdit({ instance, site, followed: result, scope, label });
    edits.push({ ...edit, target: { ...edit.target, key: `${edit.target.key}${suffix}`, copy: { path: scope, index, of: followed.length } } });
  }
  return edits;
}

function blockOf(bound: Extract<CanvasBoundText, { readonly kind: 'blocked' }>): BoundTextBlock {
  return {
    reason: bound.reason,
    file: bound.file,
    detail: 'The text is not a string the editor can write.',
    ...(bound.line === undefined ? {} : { line: bound.line }),
    ...(bound.name === undefined ? {} : { name: bound.name }),
  };
}

const NAMED_REASONS: readonly BoundTextBlock['reason'][] = [
  'call',
  'computed',
  'concatenation',
  'mutable',
  'template',
  'multiline',
  'ambiguous',
  'not-text',
  'duplicate',
  'shared',
];
function blockedLoopText(expression: string, block: BoundTextBlock | undefined): BoundPropText {
  const named = block !== undefined && NAMED_REASONS.includes(block.reason);
  return {
    value: '',
    bound: {
      kind: 'blocked',
      expression,
      file: named ? block.file : '',
      reason: named ? block.reason : 'loop',
      ...(named && block.line !== undefined ? { line: block.line } : {}),
      ...(named && block.name !== undefined ? { name: block.name } : {}),
    },
    apply: () => Promise.reject(new Error('Text from a loop is edited in its source')),
  };
}

async function followedBinding(instance: InstanceNode, site: PropTextSite, context: PropTextContext, expression?: string): Promise<BoundPropText | undefined> {
  const attr = 'props' in instance ? instance.props?.[site.prop] : undefined;
  if (attr?.type !== 'expr' || context.bound === undefined) {
    return undefined;
  }
  const followed = await context.bound(expression ?? attr.value);
  return followed === undefined || site.kind !== 'html' ? followed : htmlFollowed(followed);
}

function htmlFollowed(followed: BoundPropText): BoundPropText {
  const { bound } = followed;
  if (bound.kind === 'source' && !/[<&]/.test(followed.value)) {
    return { ...followed, apply: (typed) => followed.apply(escapedHTML(typed)) };
  }
  return {
    value: '',
    ...(followed.source === undefined ? {} : { source: followed.source }),
    bound: bound.kind === 'source' ? { kind: 'blocked', expression: bound.expression, file: bound.file, reason: 'computed' } : bound,
    apply: () => Promise.reject(new Error('HTML from data is edited in its source')),
  };
}

function derivedText(derived: NonNullable<PropTextSite['derived']>): BoundPropText {
  return {
    value: '',
    bound: { kind: 'blocked', expression: derived.expression, file: derived.file, reason: 'computed' },
    apply: () => Promise.reject(new Error('Text worked out from a prop is edited in its component')),
  };
}

function escapedHTML(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function boundPropEdit(shown: {
  readonly instance: InstanceNode;
  readonly site: PropTextSite;
  readonly followed: BoundPropText;
  readonly scope: string;
  readonly label: string;
}): CanvasTextEdit {
  const { instance, site, followed, scope } = shown;
  const run = site.kind === 'html' && followed.bound.kind === 'source';
  const path = run ? `${site.parent}#0` : site.path;
  return {
    target: {
      kind: site.parentKind,
      key: `prop:${instance.id}:${site.prop}:${path}`,
      path,
      parent: site.parent,
      value: followed.value,
      label: shown.label,
      tag: site.tag,
      siblings: site.kind === 'text' ? site.siblings : [],
      nested: false,
      scope,
      from: 'prop',
      ...(run ? { segment: 0 } : {}),
    },
    bound: followed.bound,
    apply: (typed) => followed.apply(typed),
  };
}

interface ShownProp {
  readonly instance: InstanceNode;
  readonly site: PropTextSite;
  readonly value: string;
  readonly scope: string;
  readonly setProp: PropTextContext['setProp'];
  readonly label: string;
}

function textEdit(shown: ShownProp, site: PropTextSite & { readonly kind: 'text' }) {
  const { instance, value, scope } = shown;
  const save = (typed: string) => typed.trim();
  return {
    target: {
      kind: site.parentKind,
      key: `prop:${instance.id}:${site.prop}:${site.path}`,
      path: site.path,
      parent: site.parent,
      value,
      label: shown.label,
      tag: site.tag,
      siblings: site.siblings,
      nested: false,
      scope,
      from: 'prop',
    },
    prop: { nodeID: instance.id, name: site.prop, value: save },
    apply: async (typed: string) => {
      if (save(typed) !== value) {
        shown.setProp(instance.id, site.prop, { type: 'string', value: save(typed) });
      }
    },
  } satisfies CanvasTextEdit;
}

function htmlEdits(shown: ShownProp, site: PropTextSite & { readonly kind: 'html' }): CanvasTextEdit[] {
  const children = inlineContent(shown.value);
  if (!children) {
    return [];
  }
  const { instance, scope } = shown;
  const before = nodesToHtml(children);
  const write = (html: string) => {
    if (html !== before) {
      shown.setProp(instance.id, site.prop, { type: 'string', value: html });
    }
  };
  return textRuns(children).flatMap(({ trail, value }, segment) => {
    if (value.trim() === '') {
      return [];
    }
    const own = site.parentKind === 'component' ? { lead: /^\s*/.exec(value)?.[0] ?? '', tail: /\s*$/.exec(value)?.[0] ?? '' } : undefined;
    const settled = (typed: string) => (own === undefined ? typed : `${own.lead}${typed.trim()}${own.tail}`);
    const typedHTML = (typed: string) => nodesToHtml(inlineWithValue(children, trail, settled(typed)));
    const path = `${site.parent}#${segment}`;
    const edit: CanvasTextEdit = {
      target: {
        kind: site.parentKind,
        key: `prop:${instance.id}:${site.prop}:${path}`,
        path,
        parent: site.parent,
        value,
        label: shown.label,
        tag: site.tag,
        siblings: [],
        nested: trail.length > 1,
        scope,
        from: 'prop',
        segment,
      },
      prop: { nodeID: instance.id, name: site.prop, value: typedHTML },
      apply: async (typed) => write(typedHTML(typed)),
      format: {
        states: () => inlineStatesAt(children, trail),
        apply: (selection, action) => {
          const typed = inlineWithValue(children, trail, selection.value);
          const next = formatInlineSelection(typed, { ...selection, trail }, action);
          if (next) {
            write(nodesToHtml(next));
          }
          return next !== undefined;
        },
      },
    };
    return [edit];
  });
}

function inlineContent(html: string): readonly InlineNode[] | undefined {
  const host = document.createElement('div');
  host.innerHTML = html;
  const nodes = domToNodes(host);
  return isInlineOnly(nodes) ? nodes : undefined;
}

function textRuns(children: readonly InlineNode[]) {
  const runs: { readonly trail: readonly number[]; readonly value: string }[] = [];
  const stack: {
    readonly list: readonly InlineNode[];
    readonly trail: readonly number[];
    at: number;
  }[] = [{ list: children, trail: [], at: 0 }];
  for (let visited = 0; stack.length > 0 && visited < CANVAS_TEXT_LIMIT; visited++) {
    const level = stack[stack.length - 1];
    assert(level !== undefined, 'A pending inline list exists');
    const node = level.list[level.at];
    if (node === undefined) {
      stack.pop();
      continue;
    }
    const trail = [...level.trail, level.at];
    level.at += 1;
    if (node.kind === 'text') {
      runs.push({ trail, value: node.value });
    } else if (node.kind === 'element') {
      stack.push({ list: node.children ?? [], trail, at: 0 });
    }
  }
  return runs;
}

function pageInstances(
  nodes: readonly PropNode[],
): { readonly instance: InstanceNode; readonly repeated: boolean; readonly loops: readonly LoopHead[] | undefined; readonly ordered: boolean }[] {
  type Place = 'once' | 'loop' | 'code';
  type Around = readonly LoopHead[] | undefined;
  const found: { readonly instance: InstanceNode; readonly repeated: boolean; readonly loops: Around; readonly ordered: boolean }[] = [];
  const queue: { readonly node: PropNode; readonly place: Place; readonly loops: Around; readonly ordered: boolean }[] = nodes.map((node) => ({
    node,
    place: 'once',
    loops: [],
    ordered: true,
  }));
  for (let index = 0; index < queue.length && index < 10_000; index++) {
    const entry = queue[index];
    if (!entry) {
      continue;
    }
    if (isInstance(entry.node) && entry.place !== 'code') {
      found.push({ instance: entry.node, repeated: entry.place === 'loop', loops: entry.loops, ordered: entry.ordered });
    }
    const place: Place = entry.node.kind === 'map' || entry.place === 'loop' ? 'loop' : REPEATS.includes(entry.node.kind) ? 'code' : entry.place;
    const own = entry.node.kind === 'map' ? boundLoopOf(entry.node.head ?? '') : undefined;
    const loops: Around =
      entry.loops === undefined || (entry.node.kind === 'map' && own === undefined) ? undefined : own === undefined ? entry.loops : [...entry.loops, own];
    const ordered = entry.ordered && !leavesCopiesOut(entry.node, entry.loops);
    queue.push(...childrenOf(entry.node).map((node) => ({ node, place, loops, ordered })));
  }
  return found;
}

function shownValue(instance: InstanceNode, component: ScanComponent, prop: string): string | undefined {
  const attr = 'props' in instance ? instance.props?.[prop] : undefined;
  if (attr !== undefined) {
    return attr.type === 'string' && usable(attr.value) ? attr.value : undefined;
  }
  const fallback = component.schema?.find((field) => field.name === prop)?.default;
  return typeof fallback === 'string' && usable(fallback) ? fallback : undefined;
}

function usable(value: string): boolean {
  return value.trim() !== '' && value.length <= CANVAS_TEXT_LIMIT;
}
