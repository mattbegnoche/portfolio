
export const TEMPLATE_CODE_LIMITS = {
  sourceCharsMax: 64_000,
  nodesVisitedMax: 20_000,
  statementsMax: 256,
  namesMax: 64,
  valueCharsMax: 200,
  cacheEntriesMax: 256,
  markupRootsMax: 64,
} as const satisfies Record<string, number>;

export type TemplateCodeKind = 'text' | 'number' | 'boolean' | 'list' | 'object' | 'value';

export interface TemplateCodeName {
  readonly name: string;
  readonly kind: TemplateCodeKind;
  readonly type?: string;
  readonly value?: string;
}

export type TemplateCodeShape = 'before' | 'around';

export interface TemplateCode {
  readonly code: string;
  readonly from: number;
  readonly to: number;
  readonly names: readonly TemplateCodeName[];
  readonly shape: TemplateCodeShape;
}

export type TemplateCodeHost = 'loop' | 'guarded-loop' | 'expression';
