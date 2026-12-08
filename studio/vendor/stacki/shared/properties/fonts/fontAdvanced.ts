import { assert } from '../../core/assert';
import { record, text } from '../../core/boundary';
import { FONT_LIMITS } from './fontLimits';
import { GENERIC_FAMILIES, isFamilyName } from './fontNames';

export const FONT_DISPLAYS = ['swap', 'block', 'fallback', 'optional', 'auto'] as const;
export type FontDisplay = (typeof FONT_DISPLAYS)[number];

export const FONT_FILE_FORMATS = ['woff2', 'woff', 'otf', 'ttf', 'eot'] as const;
export type FontFileFormat = (typeof FONT_FILE_FORMATS)[number];

export const FALLBACK_GENERICS = [
  'sans-serif',
  'serif',
  'monospace',
  'system-ui',
  'ui-sans-serif',
  'ui-serif',
  'ui-monospace',
  'ui-rounded',
  'cursive',
  'fantasy',
  'math',
  'emoji',
] as const;

export const STRETCH_KEYWORDS = [
  'normal',
  'ultra-condensed',
  'extra-condensed',
  'condensed',
  'semi-condensed',
  'semi-expanded',
  'expanded',
  'extra-expanded',
  'ultra-expanded',
] as const;

export const ADVANCED_LIMITS = {
  unicodeRangesMax: 64,
  settingsMax: 32,
  settingsCharsMax: 600,
  axisRangesMax: 32,
  axisValueMax: 100_000,
  codePointMax: 0x10_ffff,
  entryCodeCharsMax: 20_000,
} as const satisfies Record<string, number>;

export type AdvancedSetting<T> = { readonly kind: 'unset' } | { readonly kind: 'value'; readonly value: T } | { readonly kind: 'code' };

export interface AxisRange {
  readonly tag: string;
  readonly min: number;
  readonly max: number;
}

export interface TagSetting {
  readonly tag: string;
  readonly value: number;
}

export interface FontAdvancedView {
  readonly fallbacks: AdvancedSetting<readonly string[]>;
  readonly optimizedFallbacks: AdvancedSetting<boolean>;
  readonly display: AdvancedSetting<FontDisplay>;
  readonly subsets: AdvancedSetting<readonly string[]>;
  readonly formats: AdvancedSetting<readonly FontFileFormat[]>;
  readonly unicodeRange: AdvancedSetting<readonly string[]>;
  readonly featureSettings: AdvancedSetting<string>;
  readonly variationSettings: AdvancedSetting<string>;
  readonly stretch: AdvancedSetting<string>;
  readonly variableAxis: AdvancedSetting<readonly AxisRange[]>;
}

export const ADVANCED_KEYS = [
  'fallbacks',
  'optimizedFallbacks',
  'display',
  'subsets',
  'formats',
  'unicodeRange',
  'featureSettings',
  'variationSettings',
  'stretch',
  'variableAxis',
] as const;
export type AdvancedKey = (typeof ADVANCED_KEYS)[number];

export type AdvancedEdit =
  | { readonly key: 'fallbacks'; readonly value: readonly string[] | undefined }
  | { readonly key: 'optimizedFallbacks'; readonly value: boolean | undefined }
  | { readonly key: 'display'; readonly value: FontDisplay | undefined }
  | { readonly key: 'subsets'; readonly value: readonly string[] | undefined }
  | { readonly key: 'formats'; readonly value: readonly FontFileFormat[] | undefined }
  | { readonly key: 'unicodeRange'; readonly value: readonly string[] | undefined }
  | { readonly key: 'featureSettings'; readonly value: string | undefined }
  | { readonly key: 'variationSettings'; readonly value: string | undefined }
  | { readonly key: 'stretch'; readonly value: string | undefined }
  | { readonly key: 'variableAxis'; readonly value: readonly AxisRange[] | undefined };

export function advancedKeysFor(provider: string): readonly AdvancedKey[] {
  if (provider === 'google') {
    return ADVANCED_KEYS;
  }
  if (provider === 'other') {
    return [];
  }
  const remoteOnly: readonly AdvancedKey[] = provider === 'local' ? ['subsets', 'formats', 'variableAxis'] : ['variableAxis'];
  return ADVANCED_KEYS.filter((key) => !remoteOnly.includes(key));
}


export function isFallbackName(value: string): boolean {
  return GENERIC_FAMILIES.some((generic) => generic === value) || isFamilyName(value);
}

export function fallbacksProblem(values: readonly string[]): 'too-many' | 'invalid' | 'duplicate' | undefined {
  if (values.length > FONT_LIMITS.valuesMax) {
    return 'too-many';
  }
  if (!values.every(isFallbackName)) {
    return 'invalid';
  }
  return new Set(values.map((value) => value.toLowerCase())).size === values.length ? undefined : 'duplicate';
}

export function isSubsetName(value: string): boolean {
  return /^[a-z][a-z0-9-]{0,40}$/.test(value);
}

const UNICODE_RANGE = /^U\+([0-9A-F]{1,6})(?:-([0-9A-F]{1,6}))?$|^U\+([0-9A-F?]{1,6})$/i;

export function isUnicodeRange(value: string): boolean {
  const match = UNICODE_RANGE.exec(value);
  if (match === null) {
    return false;
  }
  if (match[3] !== undefined) {
    return /^[0-9A-F]*\?*$/i.test(match[3]) && Number.parseInt(match[3].replace(/\?/g, 'F'), 16) <= ADVANCED_LIMITS.codePointMax;
  }
  const low = Number.parseInt(match[1] ?? '', 16);
  const high = match[2] === undefined ? low : Number.parseInt(match[2], 16);
  return low <= high && high <= ADVANCED_LIMITS.codePointMax;
}

export function isAxisTag(value: string): boolean {
  return /^[A-Za-z][A-Za-z0-9]{3}$/.test(value);
}

function isAxisValue(value: number): boolean {
  return Number.isFinite(value) && Math.abs(value) <= ADVANCED_LIMITS.axisValueMax;
}

export function axisRangeProblem(range: AxisRange): 'tag' | 'value' | 'order' | undefined {
  if (!isAxisTag(range.tag)) {
    return 'tag';
  }
  if (!isAxisValue(range.min) || !isAxisValue(range.max)) {
    return 'value';
  }
  return range.min <= range.max ? undefined : 'order';
}

export function parseTagSettings(value: string): readonly TagSetting[] | undefined {
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed === 'normal' || trimmed.length > ADVANCED_LIMITS.settingsCharsMax) {
    return trimmed === 'normal' || trimmed.length === 0 ? [] : undefined;
  }
  const parts = trimmed.split(',');
  if (parts.length > ADVANCED_LIMITS.settingsMax) {
    return undefined;
  }
  const settings: TagSetting[] = [];
  for (const part of parts) {
    const match = /^\s*(["'])([A-Za-z0-9 ]{4})\1(?:\s+(-?\d+(?:\.\d+)?|on|off))?\s*$/.exec(part);
    if (match === null) {
      return undefined;
    }
    const raw = match[3];
    const number = raw === undefined || raw === 'on' ? 1 : raw === 'off' ? 0 : Number(raw);
    if (!isAxisValue(number)) {
      return undefined;
    }
    settings.push({ tag: match[2] ?? '', value: number });
  }
  return settings;
}

export function tagSettingsText(settings: readonly TagSetting[]): string {
  assert(settings.length <= ADVANCED_LIMITS.settingsMax, 'Settings are bounded');
  const written = settings.map((setting) => `"${setting.tag}" ${String(setting.value)}`).join(', ');
  assert(written.length <= ADVANCED_LIMITS.settingsCharsMax, 'Settings text is bounded');
  return written;
}

export function isStretch(value: string): boolean {
  if (STRETCH_KEYWORDS.some((keyword) => keyword === value)) {
    return true;
  }
  const match = /^(\d{1,3}(?:\.\d+)?)%(?: (\d{1,3}(?:\.\d+)?)%)?$/.exec(value);
  if (match === null) {
    return false;
  }
  const low = Number(match[1]);
  const high = match[2] === undefined ? low : Number(match[2]);
  return low > 0 && low <= high && high <= 1000;
}


function uniqueList<T>(input: unknown, bounds: { readonly minimum: number; readonly max: number }, parse: (item: unknown) => T): readonly T[] {
  if (!Array.isArray(input) || input.length > bounds.max || input.length < bounds.minimum) {
    throw new Error('Expected a bounded list');
  }
  const values = input.map(parse);
  if (new Set(values.map((value) => JSON.stringify(value))).size !== values.length) {
    throw new Error('Each value once');
  }
  return values;
}

function fallbackName(input: unknown): string {
  const value = text(input);
  if (!isFallbackName(value)) {
    throw new Error('A fallback is a family name or a generic family');
  }
  return value;
}

function subsetName(input: unknown): string {
  const value = text(input);
  if (!isSubsetName(value)) {
    throw new Error('A subset is a short lowercase name');
  }
  return value;
}

function displayValue(input: unknown): FontDisplay {
  const found = FONT_DISPLAYS.find((each) => each === input);
  if (found === undefined) {
    throw new Error('Unknown font-display');
  }
  return found;
}

function formatValue(input: unknown): FontFileFormat {
  const found = FONT_FILE_FORMATS.find((each) => each === input);
  if (found === undefined) {
    throw new Error('Unknown font format');
  }
  return found;
}

function unicodeRangeValue(input: unknown): string {
  const value = text(input);
  if (!isUnicodeRange(value)) {
    throw new Error('A unicode range is U+hex or U+hex-hex');
  }
  return value;
}

function settingsValue(input: unknown): string {
  const value = text(input);
  if (parseTagSettings(value) === undefined) {
    throw new Error('Settings are "tag" value pairs');
  }
  return value;
}

function stretchValue(input: unknown): string {
  const value = text(input);
  if (!isStretch(value)) {
    throw new Error('A stretch is a keyword or a percentage');
  }
  return value;
}

function boolValue(input: unknown): boolean {
  if (typeof input !== 'boolean') {
    throw new Error('Expected true or false');
  }
  return input;
}

function axisRange(input: unknown): AxisRange {
  const value = record(input);
  const min = value['min'];
  const max = value['max'];
  if (typeof min !== 'number' || typeof max !== 'number') {
    throw new Error('An axis range is two numbers');
  }
  const range = { tag: text(value['tag']), min, max };
  if (axisRangeProblem(range) !== undefined) {
    throw new Error('An axis range is a four-letter tag and min <= max within bounds');
  }
  return range;
}

function axisRanges(input: unknown): readonly AxisRange[] {
  return uniqueList(input, { minimum: 1, max: ADVANCED_LIMITS.axisRangesMax }, axisRange);
}

const VALUE_PARSERS = {
  fallbacks: (input: unknown) => uniqueList(input, { minimum: 0, max: FONT_LIMITS.valuesMax }, fallbackName),
  optimizedFallbacks: boolValue,
  display: displayValue,
  subsets: (input: unknown) => uniqueList(input, { minimum: 1, max: FONT_LIMITS.valuesMax }, subsetName),
  formats: (input: unknown) => uniqueList(input, { minimum: 1, max: FONT_FILE_FORMATS.length }, formatValue),
  unicodeRange: (input: unknown) => uniqueList(input, { minimum: 1, max: ADVANCED_LIMITS.unicodeRangesMax }, unicodeRangeValue),
  featureSettings: settingsValue,
  variationSettings: settingsValue,
  stretch: stretchValue,
  variableAxis: axisRanges,
} as const satisfies { readonly [K in AdvancedKey]: (input: unknown) => unknown };

function settingOf<T>(input: unknown, parse: (value: unknown) => T): AdvancedSetting<T> {
  const value = record(input);
  const kind = value['kind'];
  if (kind === 'unset' || kind === 'code') {
    return { kind };
  }
  if (kind !== 'value') {
    throw new Error('A setting is unset, a value or code');
  }
  return { kind, value: parse(value['value']) };
}

export function parseFontAdvancedView(input: unknown): FontAdvancedView {
  const value = record(input);
  return {
    fallbacks: settingOf(value['fallbacks'], VALUE_PARSERS.fallbacks),
    optimizedFallbacks: settingOf(value['optimizedFallbacks'], VALUE_PARSERS.optimizedFallbacks),
    display: settingOf(value['display'], VALUE_PARSERS.display),
    subsets: settingOf(value['subsets'], VALUE_PARSERS.subsets),
    formats: settingOf(value['formats'], VALUE_PARSERS.formats),
    unicodeRange: settingOf(value['unicodeRange'], VALUE_PARSERS.unicodeRange),
    featureSettings: settingOf(value['featureSettings'], VALUE_PARSERS.featureSettings),
    variationSettings: settingOf(value['variationSettings'], VALUE_PARSERS.variationSettings),
    stretch: settingOf(value['stretch'], VALUE_PARSERS.stretch),
    variableAxis: settingOf(value['variableAxis'], VALUE_PARSERS.variableAxis),
  };
}

export function parseAdvancedEdit(input: unknown): AdvancedEdit {
  const value = record(input);
  const raw = value['value'];
  const key = ADVANCED_KEYS.find((each) => each === value['key']);
  if (key === undefined) {
    throw new Error('Unknown advanced setting');
  }
  switch (key) {
    case 'fallbacks':
      return { key, value: raw === undefined ? undefined : VALUE_PARSERS.fallbacks(raw) };
    case 'optimizedFallbacks':
      return { key, value: raw === undefined ? undefined : VALUE_PARSERS.optimizedFallbacks(raw) };
    case 'display':
      return { key, value: raw === undefined ? undefined : VALUE_PARSERS.display(raw) };
    case 'subsets':
      return { key, value: raw === undefined ? undefined : VALUE_PARSERS.subsets(raw) };
    case 'formats':
      return { key, value: raw === undefined ? undefined : VALUE_PARSERS.formats(raw) };
    case 'unicodeRange':
      return { key, value: raw === undefined ? undefined : VALUE_PARSERS.unicodeRange(raw) };
    case 'featureSettings':
      return { key, value: raw === undefined ? undefined : VALUE_PARSERS.featureSettings(raw) };
    case 'variationSettings':
      return { key, value: raw === undefined ? undefined : VALUE_PARSERS.variationSettings(raw) };
    case 'stretch':
      return { key, value: raw === undefined ? undefined : VALUE_PARSERS.stretch(raw) };
    case 'variableAxis':
      return { key, value: raw === undefined ? undefined : VALUE_PARSERS.variableAxis(raw) };
    default: {
      const exhaustive: never = key;
      return exhaustive;
    }
  }
}

export function entryCodeText(input: unknown): string {
  const value = text(input);
  if (value.trim().length === 0 || value.length > ADVANCED_LIMITS.entryCodeCharsMax) {
    throw new Error('Entry code is bounded, non-empty text');
  }
  return value;
}
