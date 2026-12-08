
import { assert } from '../../../shared/core/assert';
import type { MessageKey, Translator } from '../../../shared/properties/i18n/messageRef';
import type { ChipKind, ChipValue } from './chipKindTypes';

const KIND_KEYS: Readonly<Record<ChipKind, MessageKey>> = {
  image: 'props.chipKind.image',
  component: 'props.chipKind.component',
  text: 'props.chipKind.text',
  markup: 'props.chipKind.markup',
  link: 'props.chipKind.link',
  number: 'props.chipKind.number',
  boolean: 'props.chipKind.boolean',
  list: 'props.chipKind.list',
  object: 'props.chipKind.object',
  entry: 'props.chipKind.entry',
  date: 'props.chipKind.date',
  function: 'props.chipKind.function',
  expression: 'props.chipKind.expression',
  empty: 'props.chipKind.empty',
  unknown: 'props.chipKind.unknown',
};

const DETAIL_CHARS_MAX = 80;

export function chipKindName(kind: ChipKind, translate: Translator): string {
  return translate(KIND_KEYS[kind]);
}

export function chipKindWords(value: ChipValue, translate: Translator): string {
  const detail = value.detail === undefined ? undefined : value.detail.slice(0, DETAIL_CHARS_MAX);
  const count = value.count;
  switch (value.kind) {
    case 'image':
      return detail === undefined || detail === '' ? translate('props.chipKind.image') : translate('props.chipKind.imageFrom', { file: detail });
    case 'component':
      return detail === undefined || detail === '' ? translate('props.chipKind.component') : translate('props.chipKind.componentNamed', { name: detail });
    case 'list':
      return countWords(count, 'props.chipKind.list', 'props.chipKind.listOf', translate);
    case 'object':
      return countWords(count, 'props.chipKind.object', 'props.chipKind.objectWith', translate);
    case 'text':
    case 'markup':
    case 'link':
    case 'number':
    case 'boolean':
    case 'entry':
    case 'date':
    case 'function':
    case 'expression':
    case 'empty':
    case 'unknown':
      return chipKindName(value.kind, translate);
    default: {
      const exhaustive: never = value.kind;
      return exhaustive;
    }
  }
}

function countWords(count: number | undefined, bare: MessageKey, counted: MessageKey, translate: Translator): string {
  if (count === undefined) {
    return translate(bare);
  }
  assert(Number.isSafeInteger(count), 'chipKindWords: a count is a whole number');
  assert(count >= 0, 'chipKindWords: a count is not negative');
  return translate(counted, { count });
}
