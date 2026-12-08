
import type { Attr } from '../../../../shared/page/pageNode';
import { assert } from '../../../../shared/core/assert';
import { LIMITS } from '../../../../shared/core/limits';
import type { SpreadReading } from '../../../editor/spread/spreadFields';
import type { FieldDefinition, PropValues } from '../propRules';
import { spreadView } from './spreadDisplay';

export function effectiveProps(written: PropValues, reading: SpreadReading, schema: readonly FieldDefinition[]): PropValues {
  if (!reading.spreads) {
    return written;
  }
  assert(schema.length <= LIMITS.propSchemaFieldsMax, 'effectiveProps: schema limit exceeded');
  const out = new Map<string, Attr>();
  for (const [name, attr] of Object.entries(written)) {
    if (attr !== undefined && attr.type !== 'spread') {
      out.set(name, attr);
    }
  }
  const fields = new Map<string, FieldDefinition>([...['src', 'width', 'height', 'poster'].map(plainField), ...schema].map((field) => [field.name, field]));
  for (const [name, field] of fields) {
    const view = spreadView(reading.field(name), field, written[name]);
    if (view.unknown) {
      out.set(name, { type: 'spread', value: view.mark?.source ?? name });
    } else if (view.fromSpread) {
      if (view.shown === undefined) {
        out.delete(name);
      } else {
        out.set(name, view.shown);
      }
    }
  }
  return Object.fromEntries(out);
}

function plainField(name: string): FieldDefinition {
  return { name, type: 'other' };
}
