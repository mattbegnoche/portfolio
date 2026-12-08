
import type { SchemaField } from './astroParserTypes';
import { readPropModel } from './propModel/readPropModel';
import { readPropForwards, type PropForwardsRead } from './propModel/propForwards';
import { schemaFieldsOf } from '../../shared/properties/propModelSchema';

export function parsePropSchema(source: string, prelude = ''): SchemaField[] {
  return schemaFieldsOf(readPropModel(source, prelude));
}

export function parsePropSchemaAndForwards(source: string, prelude = ''): { readonly schema: SchemaField[]; readonly forwards: PropForwardsRead } {
  const model = readPropModel(source, prelude);
  return { schema: schemaFieldsOf(model), forwards: readPropForwards(source, model) };
}
