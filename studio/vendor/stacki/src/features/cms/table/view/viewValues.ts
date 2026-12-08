import { assert } from '../../../../../shared/core/assert';
import type { CmsViewOperator } from '../../../../../shared/properties/cmsViews';

export type ValueKind = 'text' | 'number' | 'date' | 'boolean' | 'choice' | 'list' | 'other';

export type CellValue =
  | { readonly kind: 'empty' }
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'number'; readonly number: number }
  | { readonly kind: 'boolean'; readonly value: boolean }
  | { readonly kind: 'list'; readonly items: readonly string[] };

export const EMPTY_VALUE: CellValue = { kind: 'empty' };

export function operatorsFor(kind: ValueKind): readonly CmsViewOperator[] {
  switch (kind) {
    case 'text':
      return ['contains', 'notContains', 'is', 'isNot', 'isEmpty', 'isNotEmpty'];
    case 'choice':
      return ['is', 'isNot', 'hasAnyOf', 'isEmpty', 'isNotEmpty'];
    case 'number':
      return ['equal', 'notEqual', 'less', 'greater', 'lessOrEqual', 'greaterOrEqual', 'isEmpty', 'isNotEmpty'];
    case 'date':
      return ['on', 'before', 'after', 'isEmpty', 'isNotEmpty'];
    case 'boolean':
      return ['checked', 'unchecked'];
    case 'list':
      return ['hasAnyOf', 'hasAllOf', 'isExactly', 'contains', 'isEmpty', 'isNotEmpty'];
    case 'other':
      return ['isEmpty', 'isNotEmpty'];
    default: {
      const exhaustive: never = kind;
      return exhaustive;
    }
  }
}

export function operandOf(operator: CmsViewOperator): 'none' | 'one' | 'many' {
  switch (operator) {
    case 'isEmpty':
    case 'isNotEmpty':
    case 'checked':
    case 'unchecked':
      return 'none';
    case 'hasAnyOf':
    case 'hasAllOf':
    case 'isExactly':
      return 'many';
    case 'contains':
    case 'notContains':
    case 'is':
    case 'isNot':
    case 'equal':
    case 'notEqual':
    case 'less':
    case 'greater':
    case 'lessOrEqual':
    case 'greaterOrEqual':
    case 'before':
    case 'after':
    case 'on':
      return 'one';
    default: {
      const exhaustive: never = operator;
      return exhaustive;
    }
  }
}

export function valueText(value: CellValue): string {
  switch (value.kind) {
    case 'empty':
      return '';
    case 'text':
      return value.text;
    case 'number':
      return String(value.number);
    case 'boolean':
      return value.value ? 'true' : 'false';
    case 'list':
      return value.items.join(', ');
    default: {
      const exhaustive: never = value;
      return exhaustive;
    }
  }
}

export function isEmptyValue(value: CellValue): boolean {
  switch (value.kind) {
    case 'empty':
      return true;
    case 'text':
      return value.text.trim() === '';
    case 'list':
      return value.items.length === 0;
    case 'number':
    case 'boolean':
      return false;
    default: {
      const exhaustive: never = value;
      return exhaustive;
    }
  }
}

export function itemsOf(value: CellValue): readonly string[] {
  if (value.kind === 'list') {
    return value.items;
  }
  const text = valueText(value);
  assert(value.kind !== 'empty' || text === '', 'itemsOf: an empty value has no text');
  return text === '' ? [] : [text];
}

export function timeOf(text: string): number | undefined {
  const trimmed = text.trim();
  if (trimmed === '') {
    return undefined;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const day = Date.parse(`${trimmed}T00:00:00Z`);
    return Number.isFinite(day) && new Date(day).toISOString().slice(0, 10) === trimmed ? day : undefined;
  }
  const time = Date.parse(trimmed);
  return Number.isFinite(time) ? time : undefined;
}

export function dayOf(text: string): string | undefined {
  const time = timeOf(text);
  return time === undefined ? undefined : new Date(time).toISOString().slice(0, 10);
}
