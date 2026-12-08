
import { assert } from '../../../shared/core/assert';
import { dataTree, parseDeclarations, sampleKind, type DataContext, type TreeNode } from '../../editor/dataSuggest';
import type { ImportLike } from '../../editor/dataSource';
import { isImagePathText } from '../../editor/imageValue';
import type { ImportedValue } from '../../editor/importedValues';
import type { SchemaField } from '../../editor/dataScope';
import { isWebAddress, kindOfExpression } from './chipExpression';
import { isDecisive, type ChipScope } from './chipKind';
import { CHIP_KIND_LIMITS, type ChipKind, type ChipValue } from './chipKindTypes';

const IMAGE_EXTENSION = /\.(?:png|jpe?g|gif|webp|avif|svg|ico|bmp|tiff?)$/i;
const COMPONENT_EXTENSION = /\.(?:astro|tsx|jsx|svelte|vue)$/i;
const MARKUP_FILE = /\.(?:svg|html?)$/i;
const MARKUP_TEXT = /^\s*<(?:[A-Za-z][\w:-]*|!--)/;
const TEXT_QUERY = /^(?:raw|url|inline)$/i;
const ASTRO_COMPONENTS = new Set(['Image', 'Picture', 'Code', 'Debug', 'Font', 'ClientRouter', 'ViewTransitions']);

export function kindOfImport(imp: ImportLike): ChipValue | undefined {
  const spec = imp.path ?? '';
  const name = imp.name ?? '';
  if (imp.typeOnly === true || spec === '' || name === '') {
    return undefined;
  }
  const queryAt = spec.indexOf('?');
  const file = queryAt < 0 ? spec : spec.slice(0, queryAt);
  const query = queryAt < 0 ? '' : spec.slice(queryAt + 1);
  const named = imp.named === true;
  if (query.split('&').some((part) => TEXT_QUERY.test(part))) {
    return rawTextKind(file, query);
  }
  if (IMAGE_EXTENSION.test(file)) {
    return named ? undefined : { kind: 'image', detail: baseName(file), source: file };
  }
  if (COMPONENT_EXTENSION.test(file)) {
    return named ? undefined : { kind: 'component', detail: name };
  }
  if (spec === 'astro:assets' || spec === 'astro:components' || spec === 'astro:transitions/client') {
    return ASTRO_COMPONENTS.has(imp.imported ?? name) ? { kind: 'component', detail: name } : undefined;
  }
  return undefined;
}

function baseName(file: string): string {
  const cut = file.lastIndexOf('/');
  return cut < 0 ? file : file.slice(cut + 1);
}

export function kindOfValue(value: unknown): ChipValue {
  if (value === null || value === undefined) {
    return { kind: 'empty' };
  }
  if (typeof value === 'string') {
    return { kind: 'text' };
  }
  if (typeof value === 'number') {
    return { kind: 'number' };
  }
  if (typeof value === 'boolean') {
    return { kind: 'boolean' };
  }
  if (Array.isArray(value)) {
    return { kind: 'list', count: value.length };
  }
  if (sampleKind(value) === 'date') {
    return { kind: 'date' };
  }
  if (typeof value === 'object') {
    return { kind: 'object', count: Object.keys(value).length };
  }
  return { kind: 'unknown' };
}

function kindOfImportedValue(value: ImportedValue): ChipValue {
  switch (value.kind) {
    case 'literal':
      return kindOfExpression(value.text);
    case 'data':
      return kindOfValue(value.value);
    case 'function':
      return { kind: 'function' };
    default: {
      const exhaustive: never = value;
      return exhaustive;
    }
  }
}

const TREE_KINDS: ReadonlyMap<string, ChipKind> = new Map<string, ChipKind>([
  ['text', 'text'],
  ['markup', 'markup'],
  ['string', 'text'],
  ['enum', 'text'],
  ['number', 'number'],
  ['boolean', 'boolean'],
  ['list', 'list'],
  ['object', 'object'],
  ['rest props', 'object'],
  ['date', 'date'],
  ['image', 'image'],
  ['image url', 'image'],
  ['function', 'function'],
  ['empty', 'empty'],
]);

export function chipKindOfTreeKind(kind: string): ChipKind {
  return TREE_KINDS.get(kind) ?? 'unknown';
}

const EXPECTABLE: ReadonlySet<ChipKind> = new Set<ChipKind>(['image', 'number', 'boolean', 'list']);

export function expectedKindOfField(type: string | undefined): ChipKind | undefined {
  const kind = chipKindOfTreeKind(type ?? '');
  return EXPECTABLE.has(kind) ? kind : undefined;
}

export interface ChipNodeShape {
  readonly kind: string;
  readonly entryCount?: number | undefined;
  readonly children?: readonly { readonly key: string }[] | undefined;
  readonly preview?: string | undefined;
  readonly image?: string | undefined;
}

function isEntry(node: ChipNodeShape): boolean {
  const keys = new Set((node.children ?? []).map((child) => child.key));
  if (keys.has('collection')) {
    return keys.has('data');
  }
  return false;
}

function rawTextKind(file: string, query: string): ChipValue {
  if (MARKUP_FILE.test(file)) {
    if (/(?:^|&)raw(?:&|$)/i.test(query)) {
      return { kind: 'markup' };
    }
  }
  return { kind: 'text' };
}

export function chipValueOfNode(node: ChipNodeShape): ChipValue {
  if (isEntry(node)) {
    return { kind: 'entry' };
  }
  const kind = chipKindOfTreeKind(node.kind);
  if (kind === 'text') {
    return textValueOfNode(node);
  }
  if (kind === 'list') {
    return { kind, count: node.entryCount ?? node.children?.length };
  }
  if (kind === 'object') {
    return { kind, count: node.children?.length };
  }
  return { kind };
}

function textValueOfNode(node: ChipNodeShape): ChipValue {
  if (node.image !== undefined && node.image !== '') {
    return { kind: 'image' };
  }
  const preview = node.preview ?? '';
  if (MARKUP_TEXT.test(preview.slice(1))) {
    if (preview.startsWith('"')) {
      return { kind: 'markup' };
    }
  }
  if (preview.length >= 2 && preview.startsWith('"') && preview.endsWith('"')) {
    const words = preview.slice(1, -1);
    if (isImagePathText(words)) {
      return { kind: 'image' };
    }
    if (isWebAddress(words)) {
      return { kind: 'link' };
    }
  }
  return { kind: 'text' };
}

export function indexTree(tree: readonly TreeNode[]): Map<string, ChipValue> {
  const out = new Map<string, ChipValue>();
  const pending: TreeNode[] = [...tree];
  for (let index = 0; index < pending.length; index++) {
    if (out.size < CHIP_KIND_LIMITS.scopeNodesMax) {
      const node = pending[index];
      assert(node !== undefined, 'indexTree: a queued node');
      if (!out.has(node.path)) {
        out.set(node.path, chipValueOfNode(node));
      }
      for (const child of node.children ?? []) {
        if (pending.length < CHIP_KIND_LIMITS.scopeNodesMax) {
          pending.push(child);
        }
      }
    } else {
      break;
    }
  }
  assert(out.size <= CHIP_KIND_LIMITS.scopeNodesMax, 'indexTree: node limit');
  return out;
}

function schemaValue(field: SchemaField): ChipValue | undefined {
  if (field.shapeIsList === true) {
    return { kind: 'list' };
  }
  const kind = chipKindOfTreeKind(field.type ?? '');
  return isDecisive(kind) ? { kind } : undefined;
}

export function scanRoots(context: DataContext): Map<string, ChipValue> {
  const roots = new Map<string, ChipValue>();
  const put = (name: string, value: ChipValue | undefined): void => {
    if (value !== undefined) {
      if (isDecisive(value.kind)) {
        roots.set(name, value);
      }
    }
  };
  for (const field of context.propsSchema ?? []) {
    put(field.name, schemaValue(field));
  }
  for (const [name, initializer] of parseDeclarations(context.frontmatter ?? '')) {
    put(name, initializer.length <= CHIP_KIND_LIMITS.expressionCharsMax ? kindOfExpression(initializer) : undefined);
  }
  for (const [name, value] of Object.entries(context.importedValues ?? {})) {
    put(name, kindOfImportedValue(value));
  }
  for (const imp of context.imports ?? []) {
    put(imp.name ?? '', kindOfImport(imp));
  }
  for (const value of roots.values()) {
    assert(isDecisive(value.kind), 'scanRoots: a root says what it is or is left out');
  }
  return roots;
}

export function chipScopeOf(context: DataContext): ChipScope {
  const roots = scanRoots(context);
  const nodes = indexTree(treeOf(context));
  assert(nodes.size <= CHIP_KIND_LIMITS.scopeNodesMax, 'chipScopeOf: node limit');
  return { roots, nodes };
}

function treeOf(context: DataContext): readonly TreeNode[] {
  try {
    return dataTree(context);
  } catch (error: unknown) {
    void error;
    return [];
  }
}
