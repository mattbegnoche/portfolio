
export const CHIP_KINDS = [
  'image',
  'component',
  'text',
  'markup',
  'link',
  'number',
  'boolean',
  'list',
  'object',
  'entry',
  'date',
  'function',
  'expression',
  'empty',
  'unknown',
] as const;
export type ChipKind = (typeof CHIP_KINDS)[number];

export const CHIP_KIND_LIMITS = {
  expressionCharsMax: 512,
  expressionDepthMax: 8,
  scopeNodesMax: 5000,
  pathStepsMax: 32,
} as const;

export interface ChipValue {
  readonly kind: ChipKind;
  readonly count?: number | undefined;
  readonly detail?: string | undefined;
  readonly source?: string | undefined;
}
