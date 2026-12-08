import { boolean, list, optional, record, text } from '../core/boundary';
import { assert } from '../core/assert';
import { PLATFORM_LIMITS } from '../core/limits';

export const ENV_FIELD_TYPES = ['string', 'number', 'boolean', 'enum'] as const;
export type EnvFieldType = (typeof ENV_FIELD_TYPES)[number];

export const ENV_CONTEXTS = ['client', 'server'] as const;
export type EnvContext = (typeof ENV_CONTEXTS)[number];

export const ENV_ACCESS = ['public', 'secret'] as const;
export type EnvAccess = (typeof ENV_ACCESS)[number];

export const ENV_SCHEMA_LIMITS = {
  fieldsMax: PLATFORM_LIMITS.arrayLengthMax,
  nameCharsMax: PLATFORM_LIMITS.stringUnitsMax,
} as const satisfies Record<string, number>;

export type EnvField =
  | {
      readonly kind: 'field';
      readonly name: string;
      readonly type: EnvFieldType;
      readonly context: EnvContext | undefined;
      readonly access: EnvAccess | undefined;
      readonly optional: boolean;
    }
  | { readonly kind: 'code'; readonly name: string };

export type EnvSchema = { readonly kind: 'none' } | { readonly kind: 'code' } | { readonly kind: 'fields'; readonly fields: readonly EnvField[] };

export type ValidateSecrets = { readonly kind: 'unset' } | { readonly kind: 'value'; readonly value: boolean } | { readonly kind: 'code' };

function oneOf<const T extends readonly string[]>(values: T, input: unknown): T[number] {
  const found = values.find((value) => value === input);
  if (found === undefined) {
    throw new Error('Unexpected value');
  }
  return found;
}

function name(input: unknown): string {
  const value = text(input);
  if (value.length === 0 || value.length > ENV_SCHEMA_LIMITS.nameCharsMax) {
    throw new Error('An environment variable is named by short text');
  }
  return value;
}

function parseField(input: unknown): EnvField {
  const value = record(input);
  const kind = oneOf(['field', 'code'] as const, value['kind']);
  if (kind === 'code') {
    return { kind, name: name(value['name']) };
  }
  return {
    kind,
    name: name(value['name']),
    type: oneOf(ENV_FIELD_TYPES, value['type']),
    context: optional((each: unknown) => oneOf(ENV_CONTEXTS, each))(value['context']),
    access: optional((each: unknown) => oneOf(ENV_ACCESS, each))(value['access']),
    optional: boolean(value['optional']),
  };
}

export function parseEnvSchema(input: unknown): EnvSchema {
  const value = record(input);
  const kind = oneOf(['none', 'code', 'fields'] as const, value['kind']);
  if (kind !== 'fields') {
    return { kind };
  }
  const fields = list(parseField)(value['fields']);
  if (fields.length > ENV_SCHEMA_LIMITS.fieldsMax) {
    throw new Error('A schema is described by its first fields');
  }
  if (new Set(fields.map((field) => field.name)).size !== fields.length) {
    throw new Error('A schema names each variable once');
  }
  assert(fields.length <= ENV_SCHEMA_LIMITS.fieldsMax, 'The fields are bounded');
  return { kind, fields };
}

export function parseValidateSecrets(input: unknown): ValidateSecrets {
  const value = record(input);
  const kind = oneOf(['unset', 'value', 'code'] as const, value['kind']);
  return kind === 'value' ? { kind, value: boolean(value['value']) } : { kind };
}

export function missingFromFile(schema: EnvSchema, names: readonly string[]): readonly EnvField[] {
  if (schema.kind !== 'fields') {
    return [];
  }
  const present = new Set(names);
  return schema.fields.filter((field) => !present.has(field.name));
}

export function fieldNamed(schema: EnvSchema, variable: string): EnvField | undefined {
  return schema.kind === 'fields' ? schema.fields.find((field) => field.name === variable) : undefined;
}
