
import { object, pathText } from '../core/boundary';
import type { Result } from '../core/result';
import type { CodeStyle, FormatterId } from '../properties/formatting/formatterRegistry';
import type { FormattingSetting } from '../properties/formatting/formattingSetting';
import type { FormatterDetection, PrettierAstroState, ResolvedFormatter } from '../properties/formatting/formattingTypes';

export const FORMAT_ERROR_CODES = [
  'no-project',
  'no-formatter',
  'not-installed',
  'unsupported',
  'timeout',
  'output-too-large',
  'output-invalid',
  'failed',
  'busy',
  'node-missing',
  'unavailable',
] as const;
export type FormatErrorCode = (typeof FORMAT_ERROR_CODES)[number];

export interface FormatError {
  readonly code: FormatErrorCode;
  readonly detail?: string;
}

export type FormatTextReply = Result<{ readonly text: string }, FormatError>;

export interface FormatInfo {
  readonly setting: FormattingSetting;
  readonly settingReadable: boolean;
  readonly detection: FormatterDetection;
  readonly resolved: ResolvedFormatter;
  readonly style: CodeStyle;
  readonly extensions: readonly string[];
  readonly installed: readonly FormatterId[];
  readonly prettierAstro?: PrettierAstroState;
}

const project = { projectPath: pathText };

export const FORMATTING_PAYLOADS = {
  'format:info': object({ ...project }),
  'format:addAstroSupport': object({ ...project }),
} as const;

export type AstroSupportReply = Result<
  | { readonly kind: 'done'; readonly file: string | undefined }
  | { readonly kind: 'manual'; readonly file: string; readonly snippet: string; readonly language: 'javascript' | 'yaml' | 'toml' },
  { readonly code: 'not-prettier' | 'install-failed' | 'no-project'; readonly detail?: string }
>;

export interface FormattingResults {
  readonly 'format:info': FormatInfo;
  readonly 'format:addAstroSupport': AstroSupportReply;
}
