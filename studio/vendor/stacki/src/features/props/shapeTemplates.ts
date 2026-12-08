
import { assert } from '../../../shared/core/assert';
import type { LiteralField, LiteralValue } from './literalValue';

export const SHAPE_TEMPLATE_IDS = ['organization', 'localBusiness', 'faqPage'] as const;
export type ShapeTemplateId = (typeof SHAPE_TEMPLATE_IDS)[number];

const STRUCTURED_DATA = /json[-\s]?ld|schema\.org|structured data|rich results?/i;

export function templatesFor(documentation: string | undefined): readonly ShapeTemplateId[] {
  return documentation !== undefined && STRUCTURED_DATA.test(documentation) ? SHAPE_TEMPLATE_IDS : [];
}

const text = (value: string): LiteralValue => ({ kind: 'text', value });
const record = (fields: readonly (readonly [string, LiteralValue])[]): LiteralValue => ({
  kind: 'record',
  fields: fields.map(([key, value]): LiteralField => ({ key, value })),
});

export function templateValue(id: ShapeTemplateId): LiteralValue {
  const context = ['@context', text('https://schema.org')] as const;
  switch (id) {
    case 'organization':
      return record([context, ['@type', text('Organization')], ['name', text('')], ['url', text('')], ['logo', text('')]]);
    case 'localBusiness':
      return record([
        context,
        ['@type', text('LocalBusiness')],
        ['name', text('')],
        ['url', text('')],
        ['telephone', text('')],
        [
          'address',
          record([
            ['@type', text('PostalAddress')],
            ['streetAddress', text('')],
            ['addressLocality', text('')],
            ['postalCode', text('')],
          ]),
        ],
        ['openingHours', text('')],
      ]);
    case 'faqPage': {
      const question = record([
        ['@type', text('Question')],
        ['name', text('')],
        [
          'acceptedAnswer',
          record([
            ['@type', text('Answer')],
            ['text', text('')],
          ]),
        ],
      ]);
      const value = record([context, ['@type', text('FAQPage')], ['mainEntity', { kind: 'list', items: [question] }]]);
      assert(value.kind === 'record', 'templateValue: a template is a record');
      return value;
    }
    default: {
      const exhaustive: never = id;
      return exhaustive;
    }
  }
}
