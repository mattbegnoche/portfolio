
import type { Attr, ImportDecl } from '../../../shared/page/pageNode';
import type { ScanComponent } from '../../../shared/properties/projectScan';
import { assert } from '../../../shared/core/assert';
import { PLATFORM_LIMITS } from '../../../shared/core/limits';
import { componentReference } from './componentReference';
import { readPropsDestructure } from '../../editor/loopProps';

export interface DerivedFrom {
  readonly expression: string;
  readonly file: string;
}

export type PropTextSite =
  | {
      readonly kind: 'text';
      readonly prop: string;
      readonly derived?: DerivedFrom | undefined;
      readonly path: string;
      readonly parent: string;
      readonly parentKind: 'element' | 'component';
      readonly tag: string;
      readonly siblings: readonly string[];
    }
  | {
      readonly kind: 'html';
      readonly prop: string;
      readonly derived?: DerivedFrom | undefined;
      readonly path: string;
      readonly parent: string;
      readonly parentKind: 'element' | 'component';
      readonly tag: string;
    };

export interface PropSiteContext {
  readonly projectPath: string;
  readonly components: readonly ScanComponent[];
  readonly relative: (file: string) => string;
  readonly read: (file: string) => Promise<ComponentSource | undefined>;
}

export interface PropNode {
  readonly id?: string | undefined;
  readonly kind: string;
  readonly name?: string | undefined;
  readonly value?: string | undefined;
  readonly head?: string | undefined;
  readonly props?: Readonly<Record<string, Attr>> | undefined;
  readonly children?: readonly PropNode[] | undefined;
}

export interface ComponentSource {
  readonly nodes: readonly PropNode[];
  readonly imports: readonly ImportDecl[];
  readonly extraFrontmatter: string;
}

type PropOf = (local: string) => string | undefined;

interface Shown {
  readonly prop: string;
  readonly derived: boolean;
}

export type InstanceNode = PropNode & {
  readonly kind: 'component';
  readonly id: string;
  readonly name: string;
};

const NESTING_MAX = 3;
export const SITES_MAX = 64;
export const REPEATS: readonly string[] = ['map', 'expr'];

export function propSiteReader(context: PropSiteContext) {
  const known = new Map<string, Promise<PropTextSite[]>>();
  const sites = (component: ScanComponent, depth = 0): Promise<PropTextSite[]> => {
    if (depth > NESTING_MAX) {
      return Promise.resolve([]);
    }
    const kept = known.get(component.path);
    if (kept) {
      return kept;
    }
    const reading = readSites(component, depth, context, sites).catch(() => []);
    known.set(component.path, reading);
    return reading;
  };
  return sites;
}

async function readSites(
  component: ScanComponent,
  depth: number,
  context: PropSiteContext,
  inner: (component: ScanComponent, depth: number) => Promise<PropTextSite[]>,
): Promise<PropTextSite[]> {
  const source = await context.read(component.path);
  const props = new Set(component.schema?.map((field) => field.name) ?? []);
  if (!source || props.size === 0) {
    return [];
  }
  const propOf = propReader(source.extraFrontmatter, props);
  const derivedLocal = derivedLocals(source.extraFrontmatter, propOf);
  const imported = new Set(source.imports.map((declaration) => declaration.name));
  const rel = context.relative(component.path);
  const walked = templateNodes(source.nodes);
  const paths = new Map(walked.map(({ node, path }) => [node, `${rel}|${path}`]));
  const pathOf = (node: PropNode) => paths.get(node);
  const sites: PropTextSite[] = [];
  const derivedFrom = (expression: string): DerivedFrom => ({ expression: propName(expression), file: rel });
  for (const { node, parent } of walked) {
    const shown =
      printedSite(node, parent, { propOf, derivedLocal, pathOf, derivedFrom }) ??
      htmlSite(node, parent, { propOf, derivedLocal, pathOf, imported, derivedFrom }) ??
      loopSite(node, parent, { propOf, derivedLocal, pathOf, derivedFrom });
    if (shown) {
      sites.push(shown);
    }
    if (isInstance(node)) {
      sites.push(...(await handedOn(node, component, source, { propOf, derivedLocal, derivedFrom }, context, depth, inner)));
    }
  }
  assert(
    sites.every((site) => props.has(site.prop)),
    'Every site shows one of the props',
  );
  const textProps = new Set((component.schema ?? []).filter((field) => TEXT_PROP_TYPES.includes(field.type)).map((field) => field.name));
  const shown = sites.filter((site) => site.derived === undefined || textProps.has(site.prop));
  assert(shown.length <= sites.length, 'Only sites are dropped, never added');
  return shown.slice(0, SITES_MAX);
}

const TEXT_PROP_TYPES: readonly string[] = ['string', 'enum', 'number'];

function propReader(frontmatter: string, props: ReadonlySet<string>): PropOf {
  const entries = readPropsDestructure(frontmatter)?.entries ?? [];
  const locals = new Map(entries.map((entry) => [entry.local, entry.key]));
  const renamed = new Set(entries.filter((entry) => entry.local !== entry.key).map((entry) => entry.key));
  assert(locals.size <= entries.length, 'Each local names one destructure entry');
  return (local) => {
    const key = locals.get(local) ?? (renamed.has(local) ? undefined : local);
    return key !== undefined && props.has(key) ? key : undefined;
  };
}

interface SiteReading {
  readonly propOf: PropOf;
  readonly derivedLocal: PropOf;
  readonly pathOf: (node: PropNode) => string | undefined;
  readonly derivedFrom: (expression: string) => DerivedFrom;
}

function printedSite(node: PropNode, parent: PropNode | undefined, read: SiteReading): PropTextSite | undefined {
  const { pathOf } = read;
  const printsMarkup = childrenOf(node).some((child) => child.kind === 'element' || child.kind === 'component');
  const shown = node.kind === 'expr' && !printsMarkup ? shownProp(node.value ?? '', read) : undefined;
  if (shown === undefined || !parent) {
    return undefined;
  }
  const prop = shown.prop;
  if (parent.kind !== 'element' && parent.kind !== 'component') {
    return undefined;
  }
  const path = pathOf(node);
  const parentPath = pathOf(parent);
  const siblings = childrenOf(parent)
    .filter((child) => !['text', 'expr', 'comment'].includes(child.kind))
    .map(pathOf);
  if (!path || !parentPath || siblings.some((sibling) => sibling === undefined)) {
    return undefined;
  }
  if (shown.derived) {
    return {
      kind: 'text',
      prop,
      path: parentPath,
      parent: parentPath,
      parentKind: parent.kind,
      tag: parent.name ?? '',
      siblings: [],
      derived: read.derivedFrom(node.value ?? ''),
    };
  }
  return {
    kind: 'text',
    prop,
    path,
    parent: parentPath,
    parentKind: parent.kind,
    tag: parent.name ?? '',
    siblings: siblings.filter((sibling): sibling is string => sibling !== undefined),
  };
}

function htmlSite(node: PropNode, parent: PropNode | undefined, read: SiteReading & { readonly imported: ReadonlySet<string> }): PropTextSite | undefined {
  const attr = 'props' in node ? node.props?.['set:html'] : undefined;
  const shown = attr?.type === 'expr' ? shownProp(attr.value, read) : undefined;
  if (shown === undefined || attr?.type !== 'expr') {
    return undefined;
  }
  const prop = shown.prop;
  const fragment = node.kind === 'component' && 'name' in node && node.name === 'Fragment';
  if (fragment && 'props' in node && node.props?.['slot'] !== undefined) {
    return undefined;
  }
  const dynamicTag = node.kind === 'component' && !fragment && typeof node.name === 'string' && !read.imported.has(node.name);
  const host = fragment ? parent : node;
  if (host === undefined || (host.kind !== 'element' && !(host.kind === 'component' && (fragment || dynamicTag)))) {
    return undefined;
  }
  if (fragment && childrenOf(host).some((child) => child !== node && child.kind !== 'text')) {
    return undefined;
  }
  if (fragment && host.kind === 'component' && childrenOf(host).some((child) => child !== node && (child.value ?? '').trim() !== '')) {
    return undefined;
  }
  const path = read.pathOf(host);
  const nodePath = read.pathOf(node);
  if (path === undefined || nodePath === undefined) {
    return undefined;
  }
  const parentKind = host.kind === 'element' ? 'element' : 'component';
  if (shown.derived) {
    return { kind: 'html', prop, path, parent: path, parentKind, tag: host.name ?? '', derived: read.derivedFrom(attr.value) };
  }
  return { kind: 'html', prop, path: nodePath, parent: path, parentKind, tag: host.name ?? '' };
}

function loopSite(node: PropNode, parent: PropNode | undefined, read: SiteReading): PropTextSite | undefined {
  if (node.kind !== 'map' || parent === undefined) {
    return undefined;
  }
  if (parent.kind !== 'element' && parent.kind !== 'component') {
    return undefined;
  }
  const head = node.head ?? '';
  const source = head.slice(0, Math.max(head.lastIndexOf('.map'), 0));
  const shown = source === '' ? undefined : shownProp(source, read);
  const path = read.pathOf(parent);
  if (shown === undefined || path === undefined) {
    return undefined;
  }
  const parentKind = parent.kind === 'element' ? 'element' : 'component';
  return { kind: 'text', prop: shown.prop, path, parent: path, parentKind, tag: parent.name ?? '', siblings: [], derived: read.derivedFrom(source) };
}

const READ_NAME = /(?<![\w$.])[A-Za-z_$][\w$]*/g;
const SHOWN_EXPRESSION_CHARS_MAX = PLATFORM_LIMITS.stringUnitsMax;

function shownProp(expression: string, read: Pick<SiteReading, 'propOf' | 'derivedLocal'>): Shown | undefined {
  const bare = propName(expression);
  const exact = read.propOf(bare);
  if (exact !== undefined) {
    return { prop: exact, derived: false };
  }
  const props = propsRead(bare, (name) => read.propOf(name) ?? read.derivedLocal(name));
  if (props === undefined) {
    return undefined;
  }
  if (props.size !== 1) {
    return undefined;
  }
  const [prop] = [...props];
  assert(prop !== undefined, 'shownProp: one prop was read');
  return { prop, derived: true };
}

function propsRead(code: string, propOf: PropOf): ReadonlySet<string> | undefined {
  if (code.length > SHOWN_EXPRESSION_CHARS_MAX) {
    return undefined;
  }
  const unquoted = code.replace(/(["'`])(?:\\.|(?!\1)[^\\])*\1/g, '""');
  return new Set((unquoted.match(READ_NAME) ?? []).map(propOf).filter((prop): prop is string => prop !== undefined));
}

const LOCAL_DECLARATION = /(?:^|\n)[ \t]*(?:const|let)[ \t]+([A-Za-z_$][\w$]*)[ \t]*(?::[^=\n]+)?=(?!=)/g;

export function derivedLocals(frontmatter: string, propOf: PropOf): PropOf {
  const derived = new Map<string, string>();
  let count = 0;
  for (const match of frontmatter.matchAll(LOCAL_DECLARATION)) {
    count += 1;
    const name = match[1];
    const start = (match.index ?? 0) + match[0].length;
    const value = statementAt(frontmatter, start);
    if (name === undefined || value === undefined) {
      continue;
    }
    const props = propsRead(value, (read) => propOf(read) ?? derived.get(read));
    const [prop] = props === undefined ? [] : [...props];
    if (props?.size === 1 && prop !== undefined && propOf(name) === undefined) {
      derived.set(name, prop);
    }
  }
  assert(derived.size <= count, 'derivedLocals: one value at most per declaration');
  return (name) => derived.get(name);
}

function statementAt(text: string, start: number): string | undefined {
  let depth = 0;
  let quote: string | undefined;
  const end = Math.min(text.length, start + SHOWN_EXPRESSION_CHARS_MAX);
  for (let index = start; index < end; index += 1) {
    const char = text[index] ?? '';
    if (quote !== undefined) {
      if (char === '\\') {
        index += 1;
      } else if (char === quote) {
        quote = undefined;
      }
      continue;
    }
    if (char === '"' || char === "'" || char === '`') {
      quote = char;
    } else if ('([{'.includes(char)) {
      depth += 1;
    } else if (')]}'.includes(char)) {
      depth -= 1;
      if (depth < 0) {
        return undefined;
      }
    } else if (depth === 0 && char === ';') {
      return text.slice(start, index);
    } else if (depth === 0 && char === '\n' && !/^\s*[?:.+\-*/|&]/.test(text.slice(index + 1, index + 80))) {
      return text.slice(start, index);
    }
  }
  return end === text.length && depth === 0 ? text.slice(start, end) : undefined;
}

async function handedOn(
  node: InstanceNode,
  component: ScanComponent,
  source: ComponentSource,
  read: Pick<SiteReading, 'propOf' | 'derivedLocal' | 'derivedFrom'>,
  context: PropSiteContext,
  depth: number,
  inner: (component: ScanComponent, depth: number) => Promise<PropTextSite[]>,
): Promise<PropTextSite[]> {
  const handed = Object.entries(('props' in node ? node.props : undefined) ?? {}).flatMap(([name, attr]) => {
    const shown = attr.type === 'expr' ? shownProp(attr.value, read) : undefined;
    return shown === undefined || attr.type !== 'expr' ? [] : [{ name, prop: shown.prop, derived: shown.derived ? read.derivedFrom(attr.value) : undefined }];
  });
  if (handed.length === 0) {
    return [];
  }
  const nested = componentReference({
    name: node.name,
    project: context.projectPath,
    file: component.path,
    imports: source.imports,
    components: context.components,
  });
  if (!nested || nested.origin?.kind === 'package') {
    return [];
  }
  const sites = await inner(nested, depth + 1);
  return handed.flatMap(({ name, prop, derived }) =>
    sites
      .filter((site) => site.prop === name)
      .map((site) => (derived === undefined || site.derived !== undefined ? { ...site, prop } : derivedSite(site, prop, derived))),
  );
}

function derivedSite(site: PropTextSite, prop: string, derived: DerivedFrom): PropTextSite {
  if (site.kind === 'html') {
    return { ...site, prop, path: site.parent, derived };
  }
  return { ...site, prop, path: site.parent, siblings: [], derived };
}

function templateNodes(nodes: readonly PropNode[]) {
  type Walked = {
    readonly node: PropNode;
    readonly parent: PropNode | undefined;
    readonly path: string;
  };
  const queue: Walked[] = nodes.map((node, at) => ({ node, parent: undefined, path: String(at) }));
  const out: Walked[] = [];
  for (let index = 0; index < queue.length && index < 10_000; index++) {
    const entry = queue[index];
    if (!entry) {
      continue;
    }
    out.push(entry);
    const children = childrenOf(entry.node).map((child, at) => ({
      node: child,
      parent: entry.node,
      path: `${entry.path}.${at}`,
    }));
    queue.push(...(REPEATS.includes(entry.node.kind) && !isCondition(entry.node) ? [] : children));
  }
  return out;
}

function isCondition(node: PropNode): boolean {
  if (node.kind !== 'expr') {
    return false;
  }
  if (/\.(?:map|flatMap|forEach)\s*\(/.test(node.value ?? '')) {
    return false;
  }
  return childrenOf(node).some((child) => child.kind === 'element' || child.kind === 'component');
}

export function propName(expression: string): string {
  const bare = expression.trim();
  const inner = bare.startsWith('{') && bare.endsWith('}') ? bare.slice(1, -1) : bare;
  return inner.trim();
}

export function isInstance(node: PropNode): node is InstanceNode {
  return node.kind === 'component' && Boolean(node.id) && typeof node.name === 'string';
}

export function childrenOf(node: PropNode): readonly PropNode[] {
  return node.children ?? [];
}
