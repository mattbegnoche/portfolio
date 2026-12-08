
import type { Attr, ImportDecl } from '../../../shared/page/pageNode';
import type { ScanComponent } from '../../../shared/properties/projectScan';
import { assert } from '../../../shared/core/assert';
import { LIMITS } from '../../../shared/core/limits';
import { err, ok, type Result } from '../../../shared/core/result';
import { isEditableThroughProps, type ClosedComponentReach } from '../../../shared/properties/closedComponentReach';
import { componentReference } from './componentReference';
import { REPEATS, childrenOf, isInstance, type PropNode, type PropSiteContext } from './canvasPropSites';
import {
  MEMBERS_MAX,
  ALIAS_DEPTH_MAX,
  componentScope,
  objectLiteral,
  traceValue,
  unwrapped,
  type ComponentScope,
  type ValueSource,
} from './canvasImageExpression';

export const IMAGE_HOPS_MAX = 6;

export type ImageValueState = 'default' | 'literal' | 'asset';

export type AltTarget =
  | { readonly kind: 'prop'; readonly prop: string; readonly member?: string }
  | { readonly kind: 'attribute' }
  | { readonly kind: 'none' }
  | { readonly kind: 'fixed'; readonly file: string }
  | { readonly kind: 'blocked'; readonly expression: string };

export type ImageTarget =
  | {
      readonly kind: 'instance';
      readonly instanceId: string;
      readonly componentName: string;
      readonly componentPath: string;
      readonly srcProp: string;
      readonly srcMember?: string;
      readonly state: ImageValueState;
      readonly alt: AltTarget;
    }
  | { readonly kind: 'element'; readonly nodeId: string; readonly tag: string; readonly state: ImageValueState; readonly alt: AltTarget };

export type ImageRefusal =
  | { readonly kind: 'fixed'; readonly file: string }
  | { readonly kind: 'bound'; readonly expression: string }
  | { readonly kind: 'loop' }
  | { readonly kind: 'outside'; readonly file: string }
  | { readonly kind: 'computed'; readonly file: string; readonly expression: string }
  | { readonly kind: 'unreadable'; readonly file: string };

export interface ImageTraceContext extends PropSiteContext {
  readonly openRel: string;
  readonly file: string;
  readonly nodes: readonly PropNode[];
  readonly imports: readonly ImportDecl[];
}

interface Hop {
  readonly instance: PropNode & { readonly name: string };
  readonly component: ScanComponent;
  readonly scope: ComponentScope | undefined;
}

export async function traceImage(context: ImageTraceContext, paths: readonly string[]): Promise<Result<ImageTarget, ImageRefusal>> {
  const marked = markedPaths(paths, context.openRel);
  const own = deepest(marked.own);
  if (own === undefined) {
    const outer = [...marked.others.keys()][0];
    return err({ kind: 'outside', file: outer ?? '' });
  }
  const walked = walk(context.nodes, own);
  const top = walked.at(-1);
  if (top === undefined) {
    return err({ kind: 'outside', file: '' });
  }
  const repeated = walked.find((node) => REPEATS.includes(node.kind));
  if (repeated !== undefined) {
    return err({ kind: 'loop' });
  }
  if (isImageNode(top)) {
    return elementTarget(top, context.imports);
  }
  if (!isInstance(top)) {
    return err({ kind: 'outside', file: '' });
  }
  return instanceTarget(context, top, marked.others);
}

export type ShownImageRefusal = Extract<ImageRefusal, { readonly kind: 'bound' | 'loop' | 'outside' }>;

export type ImageDecision =
  | { readonly kind: 'edit'; readonly target: ImageTarget }
  | { readonly kind: 'explain'; readonly refusal: ShownImageRefusal }
  | { readonly kind: 'nothing'; readonly reach: ClosedComponentReach };

export function imageDecision(traced: Result<ImageTarget, ImageRefusal>): ImageDecision {
  if (traced.ok) {
    const reach = traced.value.kind === 'instance' ? 'prop' : undefined;
    assert(reach === undefined || isEditableThroughProps(reach), 'A picture a prop decides is the instance’s to change');
    return { kind: 'edit', target: traced.value };
  }
  const refusal = traced.error;
  switch (refusal.kind) {
    case 'bound':
    case 'loop':
    case 'outside':
      return { kind: 'explain', refusal };
    case 'fixed':
    case 'computed':
    case 'unreadable': {
      const reach: ClosedComponentReach = 'internal';
      assert(!isEditableThroughProps(reach), 'A picture the component decides is not the instance’s to change');
      return { kind: 'nothing', reach };
    }
    default: {
      const exhaustive: never = refusal;
      return exhaustive;
    }
  }
}

async function instanceTarget(
  context: ImageTraceContext,
  instance: PropNode & { readonly name: string; readonly id: string },
  others: ReadonlyMap<string, readonly (readonly number[])[]>,
): Promise<Result<ImageTarget, ImageRefusal>> {
  const first = componentReference({
    name: instance.name,
    project: context.projectPath,
    file: context.file,
    imports: context.imports,
    components: context.components,
  });
  if (first === undefined || first.origin?.kind === 'package') {
    return err({ kind: 'unreadable', file: first?.path ?? instance.name });
  }
  const hops: Hop[] = [{ instance, component: first, scope: undefined }];
  let image: { readonly node: PropNode; readonly scope: ComponentScope; readonly component: ScanComponent } | undefined;
  for (let step = 0; image === undefined && step < IMAGE_HOPS_MAX; step++) {
    const hop = hops[hops.length - 1];
    assert(hop !== undefined, 'There is always a hop to follow');
    const source = await context.read(hop.component.path);
    const trail = deepest(others.get(context.relative(hop.component.path)) ?? []);
    if (source === undefined || trail === undefined) {
      return err({ kind: 'unreadable', file: hop.component.path });
    }
    const node = walk(source.nodes, trail).at(-1);
    const scope = componentScope(source.extraFrontmatter);
    if (node === undefined) {
      return err({ kind: 'unreadable', file: hop.component.path });
    }
    if (isImageNode(node)) {
      image = { node, scope, component: hop.component };
    } else if (isNamedComponent(node)) {
      const next = componentReference({
        name: node.name,
        project: context.projectPath,
        file: hop.component.path,
        imports: source.imports,
        components: context.components,
      });
      if (next === undefined || next.origin?.kind === 'package') {
        return err({ kind: 'unreadable', file: next?.path ?? node.name });
      }
      hops.push({ instance: node, component: next, scope });
    } else {
      return err({ kind: 'unreadable', file: hop.component.path });
    }
  }
  if (image === undefined) {
    return err({ kind: 'unreadable', file: hops[hops.length - 1]?.component.path ?? '' });
  }
  const source = climb(attributeSource(image.node, 'src', image.scope), hops, image.component.path, 'fixed');
  if (!source.ok) {
    return source;
  }
  const alt = altOf(climb(attributeSource(image.node, 'alt', image.scope), hops, image.component.path, 'none'));
  const state = pageValueState(instance, source.value.prop, context.imports);
  if (!state.ok) {
    return state;
  }
  return ok({
    kind: 'instance',
    instanceId: instance.id,
    componentName: instance.name,
    componentPath: first.path,
    srcProp: source.value.prop,
    ...(source.value.member === undefined ? {} : { srcMember: source.value.member }),
    state: state.value,
    alt,
  });
}

function climb(
  source: ValueSource | undefined,
  hops: readonly Hop[],
  file: string,
  whenAbsent: 'fixed' | 'none',
): Result<{ readonly prop: string; readonly member?: string }, ImageRefusal> {
  assert(hops.length > 0, 'An image is reached through at least one instance');
  assert(hops.length <= IMAGE_HOPS_MAX + 1, 'An image is followed through a bounded number of instances');
  let current: ValueSource | undefined = source;
  let owner = file;
  for (let at = hops.length - 1; at >= 0; at--) {
    const hop = hops[at];
    assert(hop !== undefined, 'The hop being climbed exists');
    if (current === undefined) {
      return err(whenAbsent === 'fixed' ? { kind: 'fixed', file: owner } : { kind: 'unreadable', file: owner });
    }
    if (current.kind === 'literal') {
      return err({ kind: 'fixed', file: owner });
    }
    if (current.kind === 'blocked') {
      return err({ kind: 'computed', file: owner, expression: current.expression });
    }
    if (at === 0) {
      return ok(current.member === undefined ? { prop: current.prop } : { prop: current.prop, member: current.member });
    }
    const handed = attributeSource(hop.instance, current.prop, hop.scope ?? emptyScope);
    const host = hops[at - 1];
    assert(host !== undefined, 'A hop above the first has a host');
    owner = host.component.path;
    current = joinMember(handed, current.member);
  }
  return err({ kind: 'fixed', file: owner });
}

const emptyScope: ComponentScope = { propLocals: new Map(), consts: new Map(), defaults: new Map() };

function joinMember(handed: ValueSource | undefined, member: string | undefined): ValueSource | undefined {
  if (handed === undefined || member === undefined || handed.kind !== 'prop') {
    return handed;
  }
  return handed.member === undefined
    ? { kind: 'prop', prop: handed.prop, member }
    : { kind: 'blocked', expression: `${handed.prop}.${handed.member}.${member}` };
}

function altOf(found: Result<{ readonly prop: string; readonly member?: string }, ImageRefusal>): AltTarget {
  if (found.ok) {
    return found.value.member === undefined ? { kind: 'prop', prop: found.value.prop } : { kind: 'prop', prop: found.value.prop, member: found.value.member };
  }
  const { error } = found;
  switch (error.kind) {
    case 'fixed':
      return { kind: 'fixed', file: error.file };
    case 'computed':
      return { kind: 'blocked', expression: error.expression };
    case 'bound':
      return { kind: 'blocked', expression: error.expression };
    case 'loop':
    case 'outside':
    case 'unreadable':
      return { kind: 'none' };
    default: {
      const exhaustive: never = error;
      return exhaustive;
    }
  }
}

function elementTarget(node: PropNode, imports: readonly ImportDecl[]): Result<ImageTarget, ImageRefusal> {
  const id = node.id;
  if (id === undefined) {
    return err({ kind: 'outside', file: '' });
  }
  const state = pageValueState(node, 'src', imports);
  if (!state.ok) {
    return state;
  }
  const alt = node.props?.['alt'];
  return ok({
    kind: 'element',
    nodeId: id,
    tag: node.name ?? 'img',
    state: state.value,
    alt: alt?.type === 'expr' || alt?.type === 'spread' ? altExpression(alt) : { kind: 'attribute' },
  });
}

function altExpression(alt: Attr): AltTarget {
  return alt.type === 'expr' && /^[A-Za-z_$][\w$]*$/.test(alt.value.trim())
    ? { kind: 'attribute' }
    : { kind: 'blocked', expression: 'value' in alt ? alt.value : '' };
}

function pageValueState(node: PropNode, name: string, imports: readonly ImportDecl[]): Result<ImageValueState, ImageRefusal> {
  const attr = node.props?.[name];
  if (attr === undefined) {
    const spread = Object.keys(node.props ?? {}).find((key) => key.startsWith('...'));
    return spread === undefined ? ok('default') : err({ kind: 'bound', expression: spread });
  }
  if (attr.type === 'string') {
    return ok('literal');
  }
  if (attr.type === 'expr') {
    const expression = unwrapped(attr.value);
    const base = expression.replace(/\.src$/, '');
    return imports.some((declaration) => declaration.name === base) ? ok('asset') : err({ kind: 'bound', expression });
  }
  return err({ kind: 'bound', expression: 'value' in attr ? attr.value : name });
}

export function attributeSource(node: PropNode, name: string, scope: ComponentScope): ValueSource | undefined {
  let found: ValueSource | undefined;
  const entries = Object.entries(node.props ?? {}).slice(0, MEMBERS_MAX);
  for (const [key, attr] of entries) {
    if (key === name) {
      found =
        attr.type === 'string'
          ? { kind: 'literal', text: attr.value }
          : attr.type === 'expr'
            ? traceValue(attr.value, scope)
            : { kind: 'literal', text: undefined };
    } else if (attr.type === 'spread') {
      const spread = spreadMember(attr.value, name, scope, 0);
      found = spread ?? found;
    }
  }
  return found;
}

function spreadMember(expression: string, name: string, scope: ComponentScope, depth: number): ValueSource | undefined {
  assert(depth >= 0, 'The spread depth is never negative');
  assert(depth <= LIMITS.treeDepthMax, 'The spread depth stays within the structural bound');
  if (depth > ALIAS_DEPTH_MAX) {
    return undefined;
  }
  const text = unwrapped(expression);
  const literal = objectLiteral(text);
  if (literal !== undefined) {
    return literalMember(literal, name, scope, depth);
  }
  const traced = traceValue(text, scope);
  if (traced.kind === 'prop' && traced.member === undefined) {
    return { kind: 'prop', prop: traced.prop, member: name };
  }
  const aliased = /^[A-Za-z_$][\w$]*$/.test(text) ? scope.consts.get(text) : undefined;
  return aliased === undefined ? undefined : spreadMember(aliased, name, scope, depth + 1);
}

function literalMember(entries: NonNullable<ReturnType<typeof objectLiteral>>, name: string, scope: ComponentScope, depth: number): ValueSource | undefined {
  let found: ValueSource | undefined;
  for (const entry of entries) {
    if (entry.kind === 'member' && entry.name === name) {
      found = traceValue(entry.expression, scope);
    } else if (entry.kind === 'spread') {
      found = spreadMember(entry.expression, name, scope, depth + 1) ?? found;
    }
  }
  return found;
}

function isImageNode(node: PropNode): boolean {
  if (node.kind === 'element') {
    return node.name === 'img';
  }
  return node.kind === 'component' && 'astroAsset' in node && node.astroAsset === true;
}

function isNamedComponent(node: PropNode): node is PropNode & { readonly name: string } {
  return node.kind === 'component' && typeof node.name === 'string';
}

function markedPaths(paths: readonly string[], openRel: string) {
  assert(paths.length <= 512, 'An image carries a bounded number of marker paths');
  const own: (readonly number[])[] = [];
  const others = new Map<string, (readonly number[])[]>();
  for (const path of paths) {
    const bar = path.indexOf('|');
    const file = bar === -1 ? '' : path.slice(0, bar);
    const trail = path
      .slice(bar + 1)
      .split('.')
      .map(Number);
    if (trail.some((index) => !Number.isSafeInteger(index) || index < 0)) {
      continue;
    }
    if (file === openRel) {
      own.push(trail);
    } else {
      others.set(file, [...(others.get(file) ?? []), trail]);
    }
  }
  return { own, others };
}

function deepest(trails: readonly (readonly number[])[]): readonly number[] | undefined {
  let best: readonly number[] | undefined;
  for (const trail of trails) {
    if (best === undefined || trail.length > best.length) {
      best = trail;
    }
  }
  return best;
}

function walk(nodes: readonly PropNode[], trail: readonly number[]): readonly PropNode[] {
  const walked: PropNode[] = [];
  let list: readonly PropNode[] = nodes;
  for (const index of trail) {
    const node = list[index];
    if (node === undefined) {
      return [];
    }
    walked.push(node);
    list = childrenOf(node);
  }
  return walked;
}
