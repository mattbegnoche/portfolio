
import { assert } from '../../../shared/core/assert';
import type { Attr } from '../../../shared/page/pageNode';
import type { ValueShape } from '../../../shared/properties/valueShape';
import { arrayItems, arrayText, type Item, type ItemField } from './arrayValue';
import { objectGroupFieldsOf } from './objectGroupValue';

export type ShapeView =
  | { readonly kind: 'one'; readonly fields: readonly ItemField[]; readonly set: boolean }
  | { readonly kind: 'list'; readonly text: string; readonly items: readonly Item[] }
  | { readonly kind: 'code' };

export interface ShapeTakes {
  readonly one: boolean;
  readonly list: boolean;
}

export function shapeTakes(shape: ValueShape): ShapeTakes {
  const branches = shape.kind === 'union' ? shape.branches : [shape];
  return {
    one: branches.some((branch) => branch.kind === 'record' || branch.kind === 'group'),
    list: branches.some((branch) => branch.kind === 'list'),
  };
}

export function shapeViewOf(shape: ValueShape, written: Attr | undefined): ShapeView {
  const takes = shapeTakes(shape);
  if (written === undefined) {
    return takes.one ? { kind: 'one', fields: [], set: false } : takes.list ? { kind: 'list', text: '[]', items: [] } : { kind: 'code' };
  }
  if (written.type !== 'expr') {
    return { kind: 'code' };
  }
  const text = written.value.trim();
  if (isOff(shape, text)) {
    return takes.one ? { kind: 'one', fields: [], set: false } : { kind: 'code' };
  }
  if (text.startsWith('{')) {
    const fields = text === '{}' || /^\{\s*\}$/.test(text) ? [] : objectGroupFieldsOf(text);
    return takes.one && fields !== undefined ? { kind: 'one', fields, set: true } : { kind: 'code' };
  }
  if (text.startsWith('[')) {
    const items = arrayItems(text, 0, 'bindable');
    return takes.list && items !== undefined ? { kind: 'list', text, items } : { kind: 'code' };
  }
  return { kind: 'code' };
}

function isOff(shape: ValueShape, text: string): boolean {
  if (shape.kind !== 'union' || shape.off === undefined) {
    return false;
  }
  return text === shape.off;
}

export function oneText(fields: readonly ItemField[]): string {
  if (fields.length === 0) {
    return '{}';
  }
  const text = arrayText([{ fields }]).slice(1, -1);
  assert(objectGroupFieldsOf(text)?.length === fields.length, 'oneText: the literal reads back as its fields');
  return text;
}

export function oneAsList(fields: readonly ItemField[]): string {
  return fields.length === 0 ? '[]' : arrayText([{ fields }]);
}

export function listAsOne(items: readonly Item[]): string | undefined {
  if (items.length > 1) {
    return undefined;
  }
  const only = items[0];
  if (only === undefined) {
    return '{}';
  }
  return only.fields === undefined ? undefined : oneText(only.fields);
}

export function newFieldName(typed: string, fields: readonly ItemField[]): string | undefined {
  const name = typed.trim();
  if (name === '') {
    return undefined;
  }
  if (fields.some((field) => field.key === name)) {
    return undefined;
  }
  if (/["\\]/.test(name)) {
    return undefined;
  }
  return name;
}

export function blankField(name: string, quote: string): ItemField {
  assert(name.trim() === name, 'blankField: the name is trimmed');
  assert(name !== '', 'blankField: the name is given');
  const plain = /^[A-Za-z_$][\w$]*$/.test(name);
  return { key: name, keyQuote: plain ? undefined : '"', text: '', quote };
}
