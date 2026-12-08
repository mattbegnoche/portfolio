import { boolean, count, digest, list, optional, record, text } from '../../core/boundary';
import type { Digest } from '../../core/brand';
import type { Result } from '../../core/result';
import { webAddress } from '../seo/seoValues';
import { SITE_SETTINGS_LIMITS } from './siteSettingsLimits';

export const SITE_SECTIONS = ['address', 'urls', 'languages', 'images', 'speed', 'preview', 'security'] as const;
export type SiteSection = (typeof SITE_SECTIONS)[number];

export const PREFETCH_STRATEGIES = ['tap', 'hover', 'viewport', 'load'] as const;
export type PrefetchStrategy = (typeof PREFETCH_STRATEGIES)[number];

export type PrefetchValue = boolean | { readonly prefetchAll?: boolean; readonly defaultStrategy?: PrefetchStrategy };

export type SiteValue = string | number | boolean | readonly string[] | PrefetchValue;

export type FieldKind = 'address' | 'basePath' | 'choice' | 'toggle' | 'port' | 'locale' | 'locales' | 'domains' | 'prefetch';

export interface FieldSpec {
  readonly path: readonly string[];
  readonly kind: FieldKind;
  readonly section: SiteSection;
  readonly choices?: readonly string[];
  readonly fallback: SiteValue | undefined;
}

export const SITE_FIELD_IDS = [
  'site',
  'base',
  'trailingSlash',
  'buildFormat',
  'i18nDefaultLocale',
  'i18nLocales',
  'i18nPrefixDefault',
  'imageDomains',
  'imageLayout',
  'imageResponsiveStyles',
  'prefetch',
  'inlineStylesheets',
  'serverPort',
  'serverHost',
  'devToolbar',
  'checkOrigin',
] as const;
export type SiteFieldId = (typeof SITE_FIELD_IDS)[number];

export const SITE_FIELDS: Readonly<Record<SiteFieldId, FieldSpec>> = {
  site: { path: ['site'], kind: 'address', section: 'address', fallback: undefined },
  base: { path: ['base'], kind: 'basePath', section: 'address', fallback: '/' },
  trailingSlash: { path: ['trailingSlash'], kind: 'choice', section: 'urls', choices: ['ignore', 'always', 'never'], fallback: 'ignore' },
  buildFormat: { path: ['build', 'format'], kind: 'choice', section: 'urls', choices: ['directory', 'file', 'preserve'], fallback: 'directory' },
  i18nDefaultLocale: { path: ['i18n', 'defaultLocale'], kind: 'locale', section: 'languages', fallback: undefined },
  i18nLocales: { path: ['i18n', 'locales'], kind: 'locales', section: 'languages', fallback: undefined },
  i18nPrefixDefault: { path: ['i18n', 'routing', 'prefixDefaultLocale'], kind: 'toggle', section: 'languages', fallback: false },
  imageDomains: { path: ['image', 'domains'], kind: 'domains', section: 'images', fallback: [] },
  imageLayout: { path: ['image', 'layout'], kind: 'choice', section: 'images', choices: ['constrained', 'fixed', 'full-width', 'none'], fallback: undefined },
  imageResponsiveStyles: { path: ['image', 'responsiveStyles'], kind: 'toggle', section: 'images', fallback: false },
  prefetch: { path: ['prefetch'], kind: 'prefetch', section: 'speed', fallback: false },
  inlineStylesheets: { path: ['build', 'inlineStylesheets'], kind: 'choice', section: 'speed', choices: ['auto', 'always', 'never'], fallback: 'auto' },
  serverPort: { path: ['server', 'port'], kind: 'port', section: 'preview', fallback: 4321 },
  serverHost: { path: ['server', 'host'], kind: 'toggle', section: 'preview', fallback: false },
  devToolbar: { path: ['devToolbar', 'enabled'], kind: 'toggle', section: 'preview', fallback: true },
  checkOrigin: { path: ['security', 'checkOrigin'], kind: 'toggle', section: 'security', fallback: true },
};

export function fieldSpec(field: SiteFieldId): FieldSpec {
  return SITE_FIELDS[field];
}

export type SiteFieldView =
  | { readonly field: SiteFieldId; readonly state: 'unset' }
  | { readonly field: SiteFieldId; readonly state: 'value'; readonly value: SiteValue }
  | { readonly field: SiteFieldId; readonly state: 'code' }
  | { readonly field: SiteFieldId; readonly state: 'unsupported'; readonly written: string };

export const SITE_BLOCKS = ['config-missing', 'config-unreadable', 'config-code', 'astro-missing', 'astro-untested'] as const;
export type SiteBlock = (typeof SITE_BLOCKS)[number];

export type ReadOnlySetting = { readonly kind: 'unset' } | { readonly kind: 'code' } | { readonly kind: 'value'; readonly value: string };

export interface SiteIntegration {
  readonly name: string;
  readonly direct: boolean;
}

export type EnvNames = { readonly kind: 'none' } | { readonly kind: 'code' } | { readonly kind: 'names'; readonly names: readonly string[] };

export const SITE_ERROR_CODES = [
  'changed',
  'invalid',
  'blocked',
  'needs-permission',
  'unusual-config',
  'set-in-code',
  'unreadable',
  'not-found',
  'too-large',
  'undo-gone',
  'filesystem',
] as const;
export type SiteErrorCode = (typeof SITE_ERROR_CODES)[number];

export interface SiteError {
  readonly code: SiteErrorCode;
}

export type SiteResult<T> = Result<T, SiteError>;

export interface SiteChange {
  readonly field: SiteFieldId;
  readonly value: SiteValue | undefined;
}

export const IMPACT_REASONS = ['site-address', 'root-link'] as const;
export type ImpactReason = (typeof IMPACT_REASONS)[number];

export interface SiteImpact {
  readonly examples: readonly { readonly before: string; readonly after: string }[];
  readonly files: readonly { readonly file: string; readonly reason: ImpactReason }[];
  readonly filesMore: number;
  readonly searchFiles: boolean;
}

export interface SiteRevertRequest {
  readonly token: string;
  readonly direction: 'undo' | 'redo';
}

export interface SiteSource {
  readonly file: string;
  readonly text: string;
  readonly revision: Digest;
  readonly writable: boolean;
}

export interface SiteSaveRequest {
  readonly revision: Digest;
  readonly text: string;
}


const LOCALE = /^[A-Za-z]{2,3}(?:[_-][A-Za-z0-9]{2,8}){0,3}$/;
const DOMAIN = /^(?:\*\.)?(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)*[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/;

function plain(input: unknown): string {
  const value = text(input);
  if (value.length === 0 || value.length > SITE_SETTINGS_LIMITS.valueCharsMax || value.trim() !== value) {
    throw new Error('A setting is short text without spaces around it');
  }
  return value;
}

export function basePathValue(input: unknown): string {
  const value = plain(input);
  if (!/^\/(?:[A-Za-z0-9._~%-]+(?:\/[A-Za-z0-9._~%-]+)*\/?)?$/.test(value) || value.includes('//')) {
    throw new Error('A base path starts with / and holds letters, numbers, dots, dashes and slashes');
  }
  return value;
}

export function localeValue(input: unknown): string {
  const value = plain(input);
  if (!LOCALE.test(value)) {
    throw new Error('A language is a code such as en, fr or pt-br');
  }
  return value;
}

function stringList(input: unknown, empty: 'allow' | 'refuse', item: (value: unknown) => string): readonly string[] {
  const values = list(item)(input);
  if (values.length > SITE_SETTINGS_LIMITS.listItemsMax) {
    throw new Error('A list is too long');
  }
  if (empty === 'refuse' && values.length === 0) {
    throw new Error('A list needs at least one item');
  }
  if (new Set(values).size !== values.length) {
    throw new Error('A list names each item once');
  }
  return values;
}

function domainValue(input: unknown): string {
  const value = plain(input);
  if (!DOMAIN.test(value)) {
    throw new Error('A domain is a host name such as images.example.com');
  }
  return value;
}

function choiceValue(choices: readonly string[], input: unknown): string {
  const found = choices.find((choice) => choice === input);
  if (found === undefined) {
    throw new Error('Not one of the choices');
  }
  return found;
}

function prefetchValue(input: unknown): PrefetchValue {
  if (typeof input === 'boolean') {
    return input;
  }
  const value = record(input);
  if (Object.keys(value).some((key) => key !== 'prefetchAll' && key !== 'defaultStrategy')) {
    throw new Error('Prefetch takes prefetchAll and defaultStrategy only');
  }
  const all = optional(boolean)(value['prefetchAll']);
  const strategy = value['defaultStrategy'] === undefined ? undefined : PREFETCH_STRATEGIES.find((each) => each === value['defaultStrategy']);
  if (value['defaultStrategy'] !== undefined && strategy === undefined) {
    throw new Error('Unknown prefetch strategy');
  }
  return { ...(all === undefined ? {} : { prefetchAll: all }), ...(strategy === undefined ? {} : { defaultStrategy: strategy }) };
}

export function parseFieldValue(field: SiteFieldId, input: unknown): SiteValue {
  const spec = SITE_FIELDS[field];
  switch (spec.kind) {
    case 'address':
      return webAddress(input);
    case 'basePath':
      return basePathValue(input);
    case 'choice':
      return choiceValue(spec.choices ?? [], input);
    case 'toggle':
      return boolean(input);
    case 'port': {
      const port = count(input);
      if (port < 1 || port > 65_535) {
        throw new Error('A port is 1 to 65535');
      }
      return port;
    }
    case 'locale':
      return localeValue(input);
    case 'locales':
      return stringList(input, 'refuse', localeValue);
    case 'domains':
      return stringList(input, 'allow', domainValue);
    case 'prefetch':
      return prefetchValue(input);
    default: {
      const exhaustive: never = spec.kind;
      return exhaustive;
    }
  }
}


export function parseSiteFieldId(input: unknown): SiteFieldId {
  const found = SITE_FIELD_IDS.find((field) => field === input);
  if (found === undefined) {
    throw new Error('Unknown setting');
  }
  return found;
}

export function parseSiteRevertRequest(input: unknown): SiteRevertRequest {
  const value = record(input);
  const token = text(value['token']);
  if (!/^[A-Za-z0-9-]{1,64}$/.test(token)) {
    throw new Error('Unknown undo step');
  }
  const direction = value['direction'];
  if (direction !== 'undo' && direction !== 'redo') {
    throw new Error('An undo step runs back or forward');
  }
  return { token, direction };
}

export function parseSiteSaveRequest(input: unknown): SiteSaveRequest {
  const value = record(input);
  const source = value['text'];
  if (typeof source !== 'string' || source.length > SITE_SETTINGS_LIMITS.sourceCharsMax) {
    throw new Error('The saved text is bounded');
  }
  return { revision: digest(value['revision']), text: source };
}
