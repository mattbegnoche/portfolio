
import { assert } from '../../../shared/core/assert';
import { LIMITS } from '../../../shared/core/limits';
import { readGroq } from '../groqSyntax';
import { traceFunction } from '../loopTrace';
import { namePath, parseExpression, type Js, type ParsedModule } from '../loopSyntax';
import type { DataHomeReason, LoopScope } from './dataHomeTypes';
import { isDataFile } from './dataHomePaths';

export type Lead =
  | { readonly kind: 'literal'; readonly name: string }
  | { readonly kind: 'collection'; readonly collection: string }
  | { readonly kind: 'groq'; readonly type: string }
  | { readonly kind: 'payload'; readonly collection: string }
  | { readonly kind: 'data-import'; readonly spec: string }
  | { readonly kind: 'import-value'; readonly spec: string; readonly exported: string }
  | { readonly kind: 'import-call'; readonly spec: string; readonly exported: string }
  | { readonly kind: 'local'; readonly name: string }
  | { readonly kind: 'local-function'; readonly name: string }
  | { readonly kind: 'code'; readonly reason: DataHomeReason };

export interface LeadScope {
  readonly module: ParsedModule;
  readonly bound: ReadonlySet<string>;
  readonly loops: readonly LoopScope[];
  readonly readsProps: boolean;
}

const COLLECTION_READERS = new Set(['getCollection', 'getEntry', 'getEntries', 'getLiveCollection', 'getLiveEntry', 'getEntryBySlug', 'getDataEntryById']);
const UNCONNECTABLE_CMS = /^(?:contentful|@contentful\/|storyblok|@storyblok\/|@prismicio\/|@directus\/|@strapi\/|@builder\.io\/|@datocms\/|datocms)/;
const LITERAL_DEPTH_MAX = 16;
const LITERAL_NODES_MAX = 4096;

export function leadOfName(scope: LeadScope, name: string): Lead {
  assert(name.length > 0, 'leadOfName: a name to read');
  const imported = scope.module.imports.find((entry) => entry.name === name);
  if (imported !== undefined) {
    return leadOfImport(imported.path, imported.imported, 'value');
  }
  const declaration = scope.module.declarations.get(name);
  if (declaration !== undefined) {
    if (declaration.init === undefined) {
      return { kind: 'code', reason: 'dynamic' };
    }
    return leadOfExpression(scope, declaration.init, name);
  }
  for (let index = scope.loops.length - 1; index >= 0; index--) {
    const loop = scope.loops[index];
    if (loop !== undefined && loop.item === name) {
      const parsed = parseExpression(loop.list);
      return parsed === undefined
        ? { kind: 'code', reason: 'dynamic' }
        : leadOfExpression({ ...scope, loops: scope.loops.slice(0, index) }, parsed.expression, name);
    }
  }
  if (scope.module.functions.has(name)) {
    return { kind: 'local-function', name };
  }
  if (scope.bound.has(name)) {
    return { kind: 'code', reason: scope.readsProps ? 'prop' : 'dynamic' };
  }
  return { kind: 'code', reason: 'not-declared' };
}

export function leadOfImport(spec: string, exported: string, use: 'value' | 'call'): Lead {
  if (isDataFile(spec)) {
    return { kind: 'data-import', spec };
  }
  if (spec.startsWith('.') || spec.startsWith('@/') || spec.startsWith('~/') || spec.startsWith('/')) {
    return use === 'call' ? { kind: 'import-call', spec, exported } : { kind: 'import-value', spec, exported };
  }
  return { kind: 'code', reason: 'package' };
}

export function leadOfExpression(scope: LeadScope, expression: Js, held: string): Lead {
  const value = expression.kind === 'await' ? expression.value : expression;
  if (isLiteral(value)) {
    return { kind: 'literal', name: held };
  }
  if (value.kind === 'name') {
    return value.name === held ? { kind: 'code', reason: 'cycle' } : { kind: 'local', name: value.name };
  }
  if (value.kind === 'member' || value.kind === 'index') {
    return leadOfRoot(value, held);
  }
  if (value.kind === 'call' || value.kind === 'new') {
    return leadOfCall(scope, value, held);
  }
  return { kind: 'code', reason: 'dynamic' };
}

export function leadOfFunction(module: ParsedModule, file: string, name: string): Lead {
  const found = module.functions.get(name);
  if (found === undefined) {
    return { kind: 'code', reason: 'unknown-call' };
  }
  const trace = traceFunction(module.source, file, name);
  const last = trace.steps[trace.steps.length - 1];
  if (last?.kind === 'collection') {
    return last.source.kind === 'sanity' ? { kind: 'groq', type: last.source.collection } : { kind: 'collection', collection: last.source.collection };
  }
  for (const call of found.calls) {
    const lead = leadOfDataCall(module, call);
    if (lead !== undefined) {
      return lead;
    }
  }
  if (trace.next !== undefined) {
    return leadOfImport(trace.next.spec, trace.next.name, 'call');
  }
  const json = module.imports.find((entry) => isDataFile(entry.path) && module.source.slice(found.from).includes(entry.name));
  return json === undefined ? { kind: 'code', reason: 'unknown-call' } : { kind: 'data-import', spec: json.path };
}

function leadOfRoot(value: Js, held: string): Lead {
  const root = rootName(value);
  if (root === undefined || root === held) {
    return { kind: 'code', reason: root === held ? 'cycle' : 'dynamic' };
  }
  return { kind: 'local', name: root };
}

function leadOfCall(scope: LeadScope, call: Extract<Js, { readonly kind: 'call' | 'new' }>, held: string): Lead {
  const data = leadOfDataCall(scope.module, call);
  if (data !== undefined) {
    return data;
  }
  if (call.callee.kind === 'name') {
    const callee = call.callee.name;
    const imported = scope.module.imports.find((entry) => entry.name === callee);
    if (imported !== undefined) {
      return leadOfImport(imported.path, imported.imported, 'call');
    }
    if (scope.module.functions.has(callee)) {
      return { kind: 'local-function', name: callee };
    }
    return { kind: 'code', reason: callee === 'fetch' ? 'remote-fetch' : 'unknown-call' };
  }
  const path = namePath(call.callee);
  if (path?.[0] === 'Astro' || path?.[0] === 'import') {
    return { kind: 'code', reason: 'dynamic' };
  }
  return call.callee.kind === 'member' ? leadOfRoot(call.callee, held) : { kind: 'code', reason: 'dynamic' };
}

function leadOfDataCall(module: ParsedModule, call: Js): Lead | undefined {
  if (call.kind !== 'call') {
    return undefined;
  }
  const first = call.args[0];
  const calleeName = call.callee.kind === 'name' ? call.callee.name : undefined;
  const callee = calleeName === undefined ? undefined : module.imports.find((entry) => entry.name === calleeName);
  if (callee?.path === 'astro:content' && COLLECTION_READERS.has(callee.imported)) {
    return first?.kind === 'string' ? { kind: 'collection', collection: first.value } : { kind: 'code', reason: 'dynamic' };
  }
  for (const argument of call.args) {
    const groq = groqType(argument, module);
    if (groq !== undefined) {
      return { kind: 'groq', type: groq };
    }
  }
  const method = call.callee.kind === 'member' ? call.callee.property : undefined;
  const collection = first?.kind === 'object' ? first.entries.find((entry) => entry.key === 'collection')?.value : undefined;
  if (method === 'find' && collection?.kind === 'string') {
    return { kind: 'payload', collection: collection.value };
  }
  const root = namePath(call.callee)?.[0];
  const rootImport = root === undefined ? undefined : module.imports.find((entry) => entry.name === root);
  if (rootImport !== undefined && UNCONNECTABLE_CMS.test(rootImport.path)) {
    return { kind: 'code', reason: 'cms-not-connected' };
  }
  return undefined;
}

function groqType(node: Js, module: ParsedModule): string | undefined {
  const text = node.kind === 'string' ? node.value : node.kind === 'name' ? heldString(module, node.name) : undefined;
  if (text === undefined || !text.trim().startsWith('*')) {
    return undefined;
  }
  return readGroq(text)?.type ?? /_type\s*==\s*["']([\w.-]+)["']/.exec(text)?.[1];
}

function heldString(module: ParsedModule, name: string): string | undefined {
  const init = module.declarations.get(name)?.init;
  if (init?.kind === 'string') {
    return init.value;
  }
  const argument = init?.kind === 'call' && init.args.length === 1 ? init.args[0] : undefined;
  return argument?.kind === 'string' ? argument.value : undefined;
}

function rootName(value: Js): string | undefined {
  let current: Js = value;
  for (let depth = 0; depth < LIMITS.treeDepthMax; depth++) {
    if (current.kind === 'name') {
      return current.name;
    }
    if (current.kind === 'member' || current.kind === 'index') {
      current = current.object;
    } else if (current.kind === 'call') {
      current = current.callee;
    } else if (current.kind === 'await') {
      current = current.value;
    } else {
      return undefined;
    }
  }
  return undefined;
}

function isLiteral(value: Js): boolean {
  const pending: { readonly node: Js; readonly depth: number }[] = [{ node: value, depth: 0 }];
  for (let visited = 0; visited < LITERAL_NODES_MAX; visited++) {
    const next = pending.pop();
    if (next === undefined) {
      return true;
    }
    if (next.depth > LITERAL_DEPTH_MAX) {
      return false;
    }
    const children = literalChildren(next.node);
    if (children === undefined) {
      return false;
    }
    for (const child of children) {
      pending.push({ node: child, depth: next.depth + 1 });
    }
  }
  return false;
}

function literalChildren(node: Js): readonly Js[] | undefined {
  if (node.kind === 'string' || node.kind === 'number' || node.kind === 'boolean' || node.kind === 'null') {
    return [];
  }
  if (node.kind === 'unary') {
    return node.operator === '-' && node.value.kind === 'number' ? [] : undefined;
  }
  if (node.kind === 'array') {
    return node.items;
  }
  if (node.kind === 'object') {
    return node.entries.every((entry) => entry.key !== undefined) ? node.entries.map((entry) => entry.value) : undefined;
  }
  return undefined;
}
