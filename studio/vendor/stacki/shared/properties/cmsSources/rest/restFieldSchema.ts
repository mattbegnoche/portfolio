import type { RestFieldType } from './restDetect';

export const REST_FIELD_SCHEMA = {
  text: 'z.coerce.string()',
  'long-text': 'z.coerce.string()',
  number: 'z.coerce.number()',
  boolean: 'z.boolean()',
  date: 'z.coerce.date()',
  link: 'z.string().url()',
  image: 'z.string().url()',
  list: 'z.array(z.union([z.string(), z.number(), z.boolean()]))',
  json: 'z.string()',
} as const satisfies Record<RestFieldType, string>;

export function restFieldSchema(type: RestFieldType, role: 'address' | 'field'): string {
  const code = REST_FIELD_SCHEMA[type];
  return role === 'address' ? code : `${code}.optional()`;
}
