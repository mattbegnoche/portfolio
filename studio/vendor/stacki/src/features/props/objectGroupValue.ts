
import { assert } from '../../../shared/core/assert';
import { LIMITS } from '../../../shared/core/limits';
import type { PropShapeField } from '../../../shared/properties/propSchema';
import { arrayItems, arrayText, type ItemField } from './arrayValue';
import { blankItemOf, itemShapeOf, type ItemShapeField } from './listItemShape';
import type { FieldDefinition } from './propRules';

export function objectGroupShape(field: Pick<FieldDefinition, 'type' | 'codeKind' | 'shape' | 'shapeIsList'>): readonly ItemShapeField[] | undefined {
  if (field.type !== 'code' || field.codeKind !== 'object' || field.shapeIsList === true) {
    return undefined;
  }
  return itemShapeOf(field.shape);
}

export function requiredMembers(shape: readonly PropShapeField[] | undefined): ReadonlySet<string> {
  return new Set((shape ?? []).filter((member) => member.optional !== true).map((member) => member.name));
}

export function objectGroupFieldsOf(valueText: string | undefined): readonly ItemField[] | undefined {
  const text = (valueText ?? '').trim();
  if (text === '') {
    return [];
  }
  if (!text.startsWith('{') || !text.endsWith('}') || text.length > LIMITS.attrCharsMax) {
    return undefined;
  }
  const items = arrayItems(`[${text}]`, 0, 'bindable');
  if (items?.length !== 1) {
    return undefined;
  }
  const fields = items[0]?.fields;
  if (fields === undefined) {
    return undefined;
  }
  assert(fields.length <= LIMITS.propSchemaFieldsMax * 4, 'objectGroupFieldsOf: the fields are bounded');
  return fields;
}

export function objectGroupText(
  edited: readonly ItemField[],
  original: readonly ItemField[],
  shape: readonly ItemShapeField[],
  required: ReadonlySet<string>,
  quote: string,
): string | undefined {
  assert(quote === '"' || quote === "'" || quote === '`', 'objectGroupText: a quote is one');
  const written = new Set(original.map((field) => field.key));
  const byKey = new Map(edited.map((field) => [field.key, field]));
  const ordered = [...original.map((field) => byKey.get(field.key) ?? field), ...edited.filter((field) => !written.has(field.key))];
  const kept = ordered.filter((field) => {
    const declaration = shape.find((member) => member.name === field.key);
    if (declaration === undefined) {
      return true;
    }
    if (!written.has(field.key)) {
      return field.text !== blankTextOf(declaration, quote);
    }
    return required.has(field.key) || !(field.quote !== undefined && field.text === '');
  });
  assert(kept.length <= ordered.length, 'objectGroupText: no field is added');
  if (kept.length === 0) {
    return undefined;
  }
  const text = arrayText([{ fields: kept }]).slice(1, -1);
  assert(objectGroupFieldsOf(text)?.length === kept.length, 'objectGroupText: the literal reads back as its fields');
  return text;
}

function blankTextOf(declaration: ItemShapeField, quote: string): string {
  const blank = blankItemOf([declaration], quote).fields?.[0];
  assert(blank !== undefined, 'blankTextOf: a declaration has a blank');
  return blank.text;
}
