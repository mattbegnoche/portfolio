
import type { FormatterId } from './formatterRegistry';

export const OTHER_FORMATTERS = ['dprint', 'deno'] as const;
export type OtherFormatter = (typeof OTHER_FORMATTERS)[number];

export type DetectionSource = 'config' | 'manifest';

export type FormatterDetection =
  | { readonly kind: 'formatter'; readonly id: FormatterId; readonly source: DetectionSource; readonly file: string }
  | { readonly kind: 'other'; readonly name: OtherFormatter; readonly file: string }
  | { readonly kind: 'none' };

export type NoFormatterReason = 'setting' | 'other' | 'nothing' | 'not-installed';

export type ResolvedFormatter =
  | { readonly kind: 'formatter'; readonly id: FormatterId; readonly packageName: string; readonly version: string }
  | { readonly kind: 'none'; readonly reason: NoFormatterReason; readonly id?: FormatterId; readonly other?: OtherFormatter };

export type PrettierAstroState = 'ready' | 'not-installed' | 'not-configured';
