
import { assert } from '../../../shared/core/assert';
import { LIMITS } from '../../../shared/core/limits';
import { BINDING_ACCEPTS, type BindingAccepts } from '../../../shared/properties/bindingAccepts';
import type { MessageKey } from '../../../shared/properties/i18n/messageRef';
import type { PropField } from '../../../shared/properties/propSchema';
import { MEDIA_WORDS, mediaWord } from '../../editor/fieldNames';
import { kindOfFormat, type StringFieldKind } from '../../editor/itemFields';
import { PROP_TAG_LIMITS, readPropTags } from '../../../shared/properties/propTags';
import { chipValueOfNode, type ChipNodeShape } from '../../ui/chipKind/chipScope';

export type RowFit = 'pick' | 'reach' | 'blocked';

export interface AcceptNode extends ChipNodeShape {
  readonly path: string;
  readonly key: string;
  readonly children?: readonly AcceptNode[] | undefined;
  readonly lazy?: boolean | undefined;
}

export type RowFits = ReadonlyMap<AcceptNode, RowFit>;

const NO_FITS: RowFits = new Map();

export function rowFitsOf(tree: readonly AcceptNode[], accepts: BindingAccepts | undefined, current?: string): RowFits {
  assert(tree.length <= LIMITS.treeNodesMax, 'rowFitsOf: the roots are bounded');
  if (accepts === undefined) {
    return NO_FITS;
  }
  assert(BINDING_ACCEPTS.includes(accepts), 'rowFitsOf: a known kind');
  const order = preorder(tree);
  const fits = new Map<AcceptNode, RowFit>();
  for (let index = order.length - 1; index >= 0; index--) {
    const node = order[index];
    assert(node !== undefined, 'rowFitsOf: a visited row');
    fits.set(node, node.path === current ? 'pick' : fitOfRow(node, accepts, fits));
  }
  assert(fits.size <= order.length, 'rowFitsOf: one fit per row at most');
  return fits;
}

export function acceptsOfField(
  field: Pick<PropField, 'type' | 'name' | 'codeKind' | 'numeric'> & { readonly valueType?: PropField['valueType']; readonly doc?: string | undefined },
): BindingAccepts | undefined {
  assert(field.name.length <= LIMITS.attrCharsMax, 'acceptsOfField: a field name is bounded');
  const accepts = acceptsOfType(field);
  assert(accepts === undefined || BINDING_ACCEPTS.includes(accepts), 'acceptsOfField: a known kind or none');
  return accepts;
}

export function acceptsReasonKey(accepts: BindingAccepts): MessageKey {
  switch (accepts) {
    case 'text':
      return 'props.dataPicker.accepts.text';
    case 'number':
      return 'props.dataPicker.accepts.number';
    case 'boolean':
      return 'props.dataPicker.accepts.boolean';
    case 'list':
      return 'props.dataPicker.accepts.list';
    case 'object':
      return 'props.dataPicker.accepts.object';
    case 'image':
      return 'props.dataPicker.accepts.image';
    case 'media':
      return 'props.dataPicker.accepts.media';
    default: {
      const exhaustive: never = accepts;
      return exhaustive;
    }
  }
}

export function nothingTakesKey(accepts: BindingAccepts): MessageKey {
  switch (accepts) {
    case 'text':
      return 'props.dataPicker.nothingTakes.text';
    case 'number':
      return 'props.dataPicker.nothingTakes.number';
    case 'boolean':
      return 'props.dataPicker.nothingTakes.boolean';
    case 'list':
      return 'props.dataPicker.nothingTakes.list';
    case 'object':
      return 'props.dataPicker.nothingTakes.object';
    case 'image':
      return 'props.dataPicker.nothingTakes.image';
    case 'media':
      return 'props.dataPicker.nothingTakes.media';
    default: {
      const exhaustive: never = accepts;
      return exhaustive;
    }
  }
}

export function shownRoots<Node extends AcceptNode>(roots: readonly Node[], fits: RowFits): readonly Node[] {
  const out = roots.filter((node) => fits.get(node) !== 'blocked');
  assert(out.length <= roots.length, 'shownRoots: showing only removes rows');
  return out;
}

const IMAGE_WORDS: ReadonlySet<string> = new Set(['src', 'image', 'poster', 'logo', 'avatar', 'thumb', 'thumbnail', 'photo', 'banner', 'cover']);

function acceptsOfType(
  field: Pick<PropField, 'type' | 'name' | 'codeKind' | 'numeric'> & { readonly valueType?: PropField['valueType']; readonly doc?: string | undefined },
): BindingAccepts | undefined {
  const image = IMAGE_WORDS.has(mediaWord(field.name));
  switch (field.type) {
    case 'string':
      return acceptsOfString(field.name, formatOf(field.doc));
    case 'other':
      if (field.valueType?.kind === 'entry') {
        return 'object';
      }
      if (field.valueType?.kind === 'image') {
        return 'image';
      }
      if (field.valueType?.kind === 'shape') {
        const shape = field.valueType.shape;
        return shape.kind === 'record' || shape.kind === 'group' ? 'object' : shape.kind === 'list' ? 'list' : undefined;
      }
      if (field.codeKind === undefined) {
        return image ? 'image' : undefined;
      }
      return undefined;
    case 'number':
      return 'number';
    case 'boolean':
      return 'boolean';
    case 'enum':
      return field.numeric === true ? 'number' : 'text';
    case 'attrs':
      return 'object';
    case 'code':
      return acceptsOfCode(field.codeKind);
    default:
      return undefined;
  }
}

function acceptsOfString(name: string, format: StringFieldKind | undefined): BindingAccepts {
  const word = mediaWord(name);
  switch (format) {
    case 'image':
      return 'image';
    case undefined:
      if (IMAGE_WORDS.has(word)) {
        return 'image';
      }
      return MEDIA_WORDS.has(word) ? 'media' : 'text';
    case 'text':
    case 'longText':
    case 'richText':
    case 'video':
    case 'file':
    case 'link':
    case 'email':
    case 'phone':
    case 'color':
    case 'date':
      return MEDIA_WORDS.has(word) ? 'media' : 'text';
    default: {
      const exhaustive: never = format;
      return exhaustive;
    }
  }
}

function formatOf(documentation: string | undefined): StringFieldKind | undefined {
  if (documentation === undefined) {
    return undefined;
  }
  if (documentation.length <= PROP_TAG_LIMITS.docCharsMax) {
    return kindOfFormat(readPropTags(documentation).format);
  }
  return undefined;
}

function acceptsOfCode(codeKind: PropField['codeKind']): BindingAccepts | undefined {
  if (codeKind === undefined) {
    return 'list';
  }
  return codeKind === 'object' ? 'object' : undefined;
}

function preorder(tree: readonly AcceptNode[]): readonly AcceptNode[] {
  const pending: { readonly node: AcceptNode; readonly depth: number }[] = tree.map((node) => ({ node, depth: 0 })).reverse();
  const out: AcceptNode[] = [];
  for (let visited = 0; pending.length > 0; visited++) {
    assert(visited < LIMITS.treeNodesMax, 'rowFitsOf: node limit exceeded');
    const next = pending.pop();
    assert(next !== undefined, 'rowFitsOf: a queued row');
    assert(next.depth <= LIMITS.treeDepthMax, 'rowFitsOf: depth limit exceeded');
    out.push(next.node);
    const children = next.node.children ?? [];
    for (let index = children.length - 1; index >= 0; index--) {
      const child = children[index];
      assert(child !== undefined, 'rowFitsOf: a child row');
      pending.push({ node: child, depth: next.depth + 1 });
    }
  }
  return out;
}

function fitOfRow(node: AcceptNode, accepts: BindingAccepts, fits: ReadonlyMap<AcceptNode, RowFit>): RowFit {
  const kinds = valueKindsOf(node);
  if (kinds === 'unknown') {
    return 'pick';
  }
  if (takes(kinds, accepts)) {
    return 'pick';
  }
  const children = node.children ?? [];
  if (children.length === 0) {
    return node.lazy === true ? 'reach' : 'blocked';
  }
  for (const child of children) {
    const fit = fits.get(child);
    assert(fit !== undefined, 'fitOfRow: a child is fitted before its parent');
    if (fit !== 'blocked') {
      return 'reach';
    }
  }
  return 'blocked';
}

function takes(kinds: ReadonlySet<BindingAccepts>, accepts: BindingAccepts): boolean {
  if (accepts === 'media') {
    return kinds.has('text') || kinds.has('image');
  }
  return kinds.has(accepts);
}

const TEXT: ReadonlySet<BindingAccepts> = new Set(['text']);
const TEXT_IMAGE: ReadonlySet<BindingAccepts> = new Set(['text', 'image']);
const NUMBER: ReadonlySet<BindingAccepts> = new Set(['number']);
const BOOLEAN: ReadonlySet<BindingAccepts> = new Set(['boolean']);
const LIST: ReadonlySet<BindingAccepts> = new Set(['list']);
const OBJECT: ReadonlySet<BindingAccepts> = new Set(['object']);
const IMAGE: ReadonlySet<BindingAccepts> = new Set(['image']);
const NONE: ReadonlySet<BindingAccepts> = new Set();

export function valueKindsOf(node: AcceptNode): ReadonlySet<BindingAccepts> | 'unknown' {
  switch (node.kind) {
    case 'text':
    case 'string':
    case 'style':
      return textKindsOf(node);
    case 'enum':
      return TEXT;
    case 'image url':
      return TEXT_IMAGE;
    case 'image':
      return IMAGE;
    case 'number':
      return NUMBER;
    case 'boolean':
      return BOOLEAN;
    case 'list':
    case 'collection':
      return LIST;
    case 'object':
    case 'attrs':
    case 'rest props':
      return OBJECT;
    case 'date':
    case 'function':
    case 'slot':
      return NONE;
    default:
      return 'unknown';
  }
}

function textKindsOf(node: AcceptNode): ReadonlySet<BindingAccepts> {
  const chip = chipValueOfNode(node).kind;
  if (chip === 'image') {
    return TEXT_IMAGE;
  }
  if (chip === 'link') {
    return TEXT_IMAGE;
  }
  const preview = node.preview ?? '';
  assert(preview.length <= LIMITS.attrCharsMax, 'textKindsOf: a preview is bounded');
  return preview === '' ? TEXT_IMAGE : TEXT;
}
