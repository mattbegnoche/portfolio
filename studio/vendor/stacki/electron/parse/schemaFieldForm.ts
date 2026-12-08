
import { assert } from '../../shared/core/assert';
import { definedFields } from '../../shared/core/boundary';
import type { PropField } from '../../shared/properties/propSchema';
import type { SchemaFieldType } from '../../shared/properties/propModelSchema';
import type { SchemaField } from './astroParserTypes';

const SCHEMA_FIELD_TYPES = ['enum', 'attrs', 'code', 'string', 'number', 'boolean', 'other'] as const satisfies readonly SchemaFieldType[];

export function propFieldOf(field: SchemaField): PropField {
  const out: PropField = { ...definedFields({ ...field }), name: field.name, type: field.type, optional: field.optional, default: field.default };
  assert(out.name === field.name, 'propFieldOf: the field keeps its name');
  return out;
}

export function schemaFieldOf(field: PropField): SchemaField | undefined {
  const type = SCHEMA_FIELD_TYPES.find((candidate) => candidate === field.type);
  if (type === undefined) {
    return undefined;
  }
  const out: SchemaField = { ...field, type, default: field.default };
  assert(out.type === field.type, 'schemaFieldOf: the type is kept');
  return out;
}
