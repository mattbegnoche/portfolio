import { BOUNDARY_LIMITS } from '../../../../../shared/core/boundary';
import { err, ok } from '../../../../../shared/core/result';
import { toRecord } from '../../../../../shared/core/record';
import type { Translator } from '../../../../../shared/properties/i18n/messageRef';
import { containsHTML } from '../../../../ui/htmlFieldModel';
import { calendarValue } from '../../../../ui/dateFieldModel';
import { CSS_COLOR, isExpr, type FieldType } from '../../cmsSchema';
import { bestType } from '../../cmsTypes';
import type { CellEdit, CellState, ParsedCell } from '../tableTypes';

export const VALUE_COLUMN = '\u0000value';

export function localValue(item: unknown, key: string): unknown {
  if (key === VALUE_COLUMN) {
    return item;
  }
  return toRecord(item)?.[key];
}

export function localCellType(fieldType: FieldType, value: unknown): FieldType {
  return value === undefined ? fieldType : bestType(fieldType, value);
}

export function localCell(fieldType: FieldType, value: unknown): CellState {
  const type = localCellType(fieldType, value);
  const html = typeof value === 'string' && containsHTML(value);
  return { edit: editOf(type, { html }), text: textOf(value), pasteable: pasteable(type, { html }), loading: false };
}

function editOf(type: FieldType, look: { readonly html: boolean }): CellEdit {
  switch (type) {
    case 'text':
    case 'empty':
    case 'email':
    case 'link':
    case 'phone':
      return look.html ? 'sheet' : 'text';
    case 'number':
      return 'number';
    case 'boolean':
      return 'toggle';
    case 'longtext':
      return look.html ? 'sheet' : 'longtext';
    case 'code':
    case 'image':
    case 'date':
    case 'color':
    case 'list':
    case 'object':
    case 'objects':
      return 'sheet';
    default: {
      const exhaustive: never = type;
      return exhaustive;
    }
  }
}

function pasteable(type: FieldType, look: { readonly html: boolean }): boolean {
  switch (type) {
    case 'text':
    case 'empty':
    case 'email':
    case 'link':
    case 'phone':
    case 'longtext':
      return !look.html;
    case 'number':
    case 'boolean':
    case 'date':
    case 'color':
      return true;
    case 'code':
    case 'image':
    case 'list':
    case 'object':
    case 'objects':
      return false;
    default: {
      const exhaustive: never = type;
      return exhaustive;
    }
  }
}

export function textOf(value: unknown): string | undefined {
  if (value === undefined || value === null) {
    return '';
  }
  if (isExpr(value)) {
    return undefined;
  }
  if (typeof value === 'boolean') {
    return value ? 'TRUE' : 'FALSE';
  }
  if (typeof value === 'number') {
    return String(value);
  }
  if (typeof value === 'string') {
    return value;
  }
  return undefined;
}

const EMAIL = /^(mailto:)?[^\s@]+@[^\s@]+\.[^\s@]+$/;
const NUMBER = /^-?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/;
const LINK = /^(https?:\/\/\S+|\/\S*|#\S*|mailto:\S+|tel:\S+)$/;
const TRUE_WORDS = ['true', 'yes', 'y', '1', 'on'];
const FALSE_WORDS = ['false', 'no', 'n', '0', 'off'];

export function parseLocal(type: FieldType, text: string, translate: Translator): ParsedCell {
  if (text.length > BOUNDARY_LIMITS.textLengthMax) {
    return err(translate('cms.table.reasonTooLong'));
  }
  const trimmed = text.trim();
  switch (type) {
    case 'text':
    case 'empty':
    case 'phone':
    case 'longtext':
      return ok(text);
    case 'email':
      return trimmed === '' || EMAIL.test(trimmed) ? ok(trimmed) : err(translate('cms.table.reasonEmail'));
    case 'link':
      return trimmed === '' || LINK.test(trimmed) ? ok(trimmed) : err(translate('cms.table.reasonLink'));
    case 'number':
      return parseNumber(trimmed, translate);
    case 'boolean':
      return parseBoolean(trimmed, translate);
    case 'date':
      return trimmed === '' || calendarValue(trimmed) !== undefined ? ok(trimmed) : err(translate('cms.table.reasonDate'));
    case 'color':
      return trimmed === '' || CSS_COLOR.test(trimmed) ? ok(trimmed) : err(translate('cms.table.reasonColor'));
    case 'code':
    case 'image':
    case 'list':
    case 'object':
    case 'objects':
      return err(translate('cms.table.notPasteable'));
    default: {
      const exhaustive: never = type;
      return exhaustive;
    }
  }
}

function parseNumber(trimmed: string, translate: Translator): ParsedCell {
  if (trimmed === '') {
    return ok('');
  }
  if (!NUMBER.test(trimmed)) {
    return err(translate('cms.table.reasonNumber'));
  }
  const value = Number(trimmed);
  return Number.isFinite(value) ? ok(value) : err(translate('cms.table.reasonNumber'));
}

export function parseBoolean(trimmed: string, translate: Translator): ParsedCell {
  const word = trimmed.toLowerCase();
  if (TRUE_WORDS.includes(word) || word === translate('cmsRemote.common.yes').toLowerCase()) {
    return ok(true);
  }
  if (FALSE_WORDS.includes(word) || word === translate('cmsRemote.common.no').toLowerCase()) {
    return ok(false);
  }
  return err(translate('cms.table.reasonYesNo'));
}
