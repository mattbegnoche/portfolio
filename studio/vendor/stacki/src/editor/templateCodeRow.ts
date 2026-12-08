
import { assert } from '../../shared/core/assert';
import { LIMITS } from '../../shared/core/limits';
import { TEMPLATE_CODE_LIMITS, readFunctionNames, readTemplateCode, type TemplateCode, type TemplateCodeName } from '../../shared/page/templateCode';
import type { EditorNode } from './pageView';

const CODE_ROW_SUFFIX = '#code';

export function templateCodeRowId(ownerId: string): string {
  assert(ownerId.length > 0, 'templateCodeRowId: a Code row belongs to a loop');
  assert(!ownerId.includes('#'), 'templateCodeRowId: a node id never holds #');
  return ownerId + CODE_ROW_SUFFIX;
}

export function templateCodeOwnerOf(id: string | undefined): string | undefined {
  if (id === undefined || !id.endsWith(CODE_ROW_SUFFIX)) {
    return undefined;
  }
  const owner = id.slice(0, -CODE_ROW_SUFFIX.length);
  return owner.length > 0 ? owner : undefined;
}

export function templateCodeOf(node: EditorNode): TemplateCode | undefined {
  if (node.kind === 'function') {
    return node.source === undefined ? undefined : readTemplateCode(node.source, 'expression');
  }
  if (node.kind !== 'map') {
    return undefined;
  }
  if (node.body === undefined && node.bodyParts === undefined) {
    return undefined;
  }
  if (node.source !== undefined) {
    const guarded = node.children.some((child) => child.kind === 'cond' && child.guard !== undefined);
    return readTemplateCode(node.source, guarded ? 'guarded-loop' : 'loop');
  }
  if (node.body === undefined || node.body.length === 0) {
    return undefined;
  }
  const code = readTemplateCode(`{_.map(() => {\n${node.body.join('\n')}\nreturn <i />;\n})}`, 'loop');
  return code === undefined ? undefined : { ...code, from: -1, to: -1 };
}

export type TemplateCodeOwner = 'loop' | 'function';

export function templateCodeOwnerKind(owner: EditorNode): TemplateCodeOwner {
  assert(owner.kind === 'map' || owner.kind === 'function', 'templateCodeOwnerKind: only a loop or a function has a Code row');
  return owner.kind === 'function' ? 'function' : 'loop';
}

export function templateCodeTip(
  host: TemplateCodeOwner,
  code: TemplateCode,
): 'structure.code.tip' | 'structure.code.tipAround' | 'structure.code.functionTip' | 'structure.code.functionTipAround' {
  switch (host) {
    case 'loop':
      return code.shape === 'around' ? 'structure.code.tipAround' : 'structure.code.tip';
    case 'function':
      return code.shape === 'around' ? 'structure.code.functionTipAround' : 'structure.code.functionTip';
    default: {
      const exhaustive: never = host;
      return exhaustive;
    }
  }
}

export function templateCodeNames(node: EditorNode): readonly string[] {
  return scopeNamesOf(node).map((entry) => entry.name);
}

function scopeNamesOf(node: EditorNode): readonly TemplateCodeName[] {
  if (node.kind === 'function') {
    return node.source === undefined ? [] : readFunctionNames(node.source);
  }
  return templateCodeOf(node)?.names ?? [];
}

export interface TemplateCodeSelection {
  readonly ownerId: string;
  readonly host: TemplateCodeOwner;
  readonly code: TemplateCode;
  readonly range: { readonly from: number; readonly to: number } | undefined;
}

export function templateCodeSelectionOf(nodes: readonly EditorNode[], selectedId: string | undefined): TemplateCodeSelection | undefined {
  const ownerId = templateCodeOwnerOf(selectedId);
  if (ownerId === undefined) {
    return undefined;
  }
  const owner = findNode(nodes, ownerId);
  const code = owner === undefined ? undefined : templateCodeOf(owner);
  if (owner === undefined || code === undefined) {
    return undefined;
  }
  const start = owner.start;
  const shift = braceShift(owner);
  const range = start === undefined || code.from < 0 ? undefined : { from: start + code.from + shift, to: start + code.to + shift };
  assert(range === undefined || range.from < range.to, 'templateCodeSelectionOf: the code covers some text');
  return { ownerId, host: templateCodeOwnerKind(owner), code, range };
}

function braceShift(owner: EditorNode): number {
  if (owner.kind !== 'function' || owner.source === undefined || owner.start === undefined || owner.end === undefined) {
    return 0;
  }
  const written = owner.end - owner.start;
  assert(written === owner.source.length || written === owner.source.length - 2, 'braceShift: a function is read as written, or without its braces');
  return written === owner.source.length ? 0 : -1;
}

export function templateCodeNamesIn(ancestors: readonly EditorNode[]): readonly TemplateCodeName[] {
  assert(ancestors.length <= LIMITS.treeDepthMax + 1, 'templateCodeNamesIn: ancestors are bounded by the tree depth');
  const names: TemplateCodeName[] = [];
  for (const ancestor of ancestors) {
    names.push(...scopeNamesOf(ancestor));
  }
  return names;
}

function findNode(nodes: readonly EditorNode[], id: string): EditorNode | undefined {
  const pending = [...nodes];
  for (let index = 0; index < pending.length; index++) {
    assert(index < LIMITS.treeNodesMax, 'templateCodeSelectionOf: node limit exceeded');
    const node = pending[index];
    if (node === undefined) {
      continue;
    }
    if (node.id === id) {
      return node;
    }
    pending.push(...(node.children ?? []));
  }
  return undefined;
}

export function templateCodeNamesText(names: readonly TemplateCodeName[]): string {
  assert(names.length <= TEMPLATE_CODE_LIMITS.namesMax * (LIMITS.treeDepthMax + 1), 'templateCodeNamesText: names are bounded');
  return names.map((entry) => (entry.type === undefined ? entry.name : `${entry.name}: ${entry.type}`)).join(', ');
}
