import { boolean, count, digest, list, optional, pathText, record, text } from '../../core/boundary';
import type { Digest } from '../../core/brand';
import type { Result } from '../../core/result';
import type { FontAdvancedView } from './fontAdvanced';
import { FONT_FORMATS, type FontFormat } from './fontFormat';
import { FONT_LIMITS } from './fontLimits';
import { FONT_PROVIDER_SPECS, isAdobeProjectId, isPackageName, type FontProvider } from './fontProviderRegistry';
import { FALLBACKS, isCssVariable, isFamilyName, type Fallback } from './fontNames';

export { FONT_PROVIDERS, type FontProvider } from './fontProviderRegistry';

export const ONLINE_PROVIDERS = ['google', 'fontsource', 'bunny', 'fontshare', 'adobe', 'npm', 'googleicons'] as const;
export type OnlineProvider = (typeof ONLINE_PROVIDERS)[number];
export type PlainOnlineProvider = Exclude<OnlineProvider, 'adobe' | 'npm'>;

export const FONT_STYLES = ['normal', 'italic'] as const;
export type FontStyle = (typeof FONT_STYLES)[number];

export interface FontFaceView {
  readonly file: string;
  readonly weight: string | undefined;
  readonly style: string | undefined;
  readonly bytes: number | undefined;
}

export const FONT_USE_KINDS = ['tag', 'css'] as const;
export type FontUseKind = (typeof FONT_USE_KINDS)[number];

export interface FontUse {
  readonly kind: FontUseKind;
  readonly file: string;
  readonly line: number;
}

export const PROVIDER_DETAIL_KINDS = ['none', 'adobe', 'npm', 'code'] as const;
export type ProviderDetail =
  | { readonly kind: 'none' }
  | { readonly kind: 'adobe'; readonly projects: readonly string[] }
  | { readonly kind: 'npm'; readonly package: string | undefined }
  | { readonly kind: 'code' };

export const ADOBE_PROJECTS_MAX = 8;

export type FontFamilyView =
  | {
      readonly kind: 'family';
      readonly name: string;
      readonly cssVariable: string;
      readonly provider: FontProvider;
      readonly detail: ProviderDetail;
      readonly weights: readonly string[] | undefined;
      readonly styles: readonly string[] | undefined;
      readonly subsets: readonly string[] | undefined;
      readonly fallbacks: readonly string[] | undefined;
      readonly faces: readonly FontFaceView[];
      readonly uses: readonly FontUse[];
      readonly roles: readonly string[];
      readonly advanced: FontAdvancedView;
      readonly code: string | undefined;
    }
  | { readonly kind: 'code'; readonly position: number };

export const FONTS_SUPPORT = ['supported', 'untested', 'missing'] as const;
export type FontsSupportKind = (typeof FONTS_SUPPORT)[number];

export interface FontsSupport {
  readonly kind: FontsSupportKind;
  readonly version: string | undefined;
}

export const FONTS_CONFIG = ['plain', 'none', 'code', 'missing', 'unreadable'] as const;
export type FontsConfigKind = (typeof FONTS_CONFIG)[number];

export const OTHER_SETUP_KINDS = ['font-face', 'google-link', 'fontsource-package', 'loose-file', 'tailwind-theme'] as const;
export type OtherSetupKind = (typeof OTHER_SETUP_KINDS)[number];

export interface OtherSetup {
  readonly kind: OtherSetupKind;
  readonly family: string | undefined;
  readonly file: string;
  readonly movable: boolean;
  readonly code: string | undefined;
  readonly bytes: number | undefined;
}

export const ROLE_PURPOSES = ['heading', 'body', 'code', 'display', 'other'] as const;
export type RolePurpose = (typeof ROLE_PURPOSES)[number];

export interface FontRoleView {
  readonly variable: string;
  readonly purpose: RolePurpose;
  readonly file: string | undefined;
  readonly line: number | undefined;
  readonly target: string | undefined;
  readonly editable: boolean;
}

export interface WeightUse {
  readonly weight: number;
  readonly uses: number;
}

export interface HeadView {
  readonly file: string;
  readonly pages: number;
  readonly hasFontTag: boolean;
}

export const FONT_PROBLEM_CODES = [
  'tag-not-configured',
  'tag-computed',
  'no-tag',
  'duplicate-variable',
  'file-missing',
  'variable-undefined',
  'name-not-loaded',
  'config-code',
  'config-unreadable',
] as const;
export type FontProblemCode = (typeof FONT_PROBLEM_CODES)[number];

export interface FontProblem {
  readonly code: FontProblemCode;
  readonly subject: string;
  readonly file: string | undefined;
  readonly line: number | undefined;
  readonly suggestion: string | undefined;
}

export const FONTS_BLOCKS = ['untested-astro', 'missing-astro', 'config-code', 'config-missing', 'config-unreadable'] as const;
export type FontsBlock = (typeof FONTS_BLOCKS)[number];

export interface FontsState {
  readonly revision: Digest;
  readonly support: FontsSupport;
  readonly config: { readonly kind: FontsConfigKind; readonly file: string | undefined };
  readonly families: readonly FontFamilyView[];
  readonly other: readonly OtherSetup[];
  readonly heads: readonly HeadView[];
  readonly problems: readonly FontProblem[];
  readonly folder: string;
  readonly block: FontsBlock | undefined;
  readonly roles: readonly FontRoleView[];
  readonly weightUses: readonly WeightUse[];
  readonly italicUses: number;
  readonly unfinished: readonly string[] | undefined;
}

export const FONT_REFUSALS = ['not-font', 'collection', 'too-large', 'mismatch', 'damaged', 'unreadable', 'batch-full'] as const;
export type FontRefusal = (typeof FONT_REFUSALS)[number];

export interface FontAxis {
  readonly tag: string;
  readonly min: number;
  readonly max: number;
}

export type FontFileInspection =
  | {
      readonly kind: 'ready';
      readonly token: Digest;
      readonly name: string;
      readonly format: FontFormat;
      readonly bytes: number;
      readonly family: string | undefined;
      readonly weight: number | undefined;
      readonly style: FontStyle;
      readonly axes: readonly FontAxis[];
      readonly license: string | undefined;
      readonly existing: string | undefined;
    }
  | { readonly kind: 'refused'; readonly name: string; readonly reason: FontRefusal };

export interface FontInspection {
  readonly files: readonly FontFileInspection[];
}

export interface UploadFace {
  readonly token: Digest;
  readonly weight: string;
  readonly style: FontStyle;
}

export type OnlineChoice =
  | { readonly provider: PlainOnlineProvider }
  | { readonly provider: 'adobe'; readonly project: string }
  | { readonly provider: 'npm'; readonly package: string };

export type FontSource =
  | { readonly kind: 'upload'; readonly faces: readonly UploadFace[] }
  | ({
      readonly kind: 'online';
      readonly weights: readonly number[];
      readonly italic: boolean;
      readonly subsets: readonly string[];
    } & OnlineChoice);

export interface FontSetupRequest {
  readonly revision: Digest;
  readonly family: string;
  readonly cssVariable: string;
  readonly fallback: Fallback;
  readonly preload: boolean;
  readonly head: string | undefined;
  readonly source: FontSource;
}

export const FONT_CHANGE_KINDS = ['add-file', 'remove-file', 'edit-config', 'edit-head', 'edit-css'] as const;
export type FontChangeKind = (typeof FONT_CHANGE_KINDS)[number];

export interface FontChangeView {
  readonly kind: FontChangeKind;
  readonly file: string;
  readonly added: string | undefined;
  readonly removed: string | undefined;
}

export const FONT_NOTE_KINDS = ['css-use', 'weight-in-use', 'italic-in-use', 'old-setup-stays', 'file-kept'] as const;
export type FontNoteKind = (typeof FONT_NOTE_KINDS)[number];

export interface FontNote {
  readonly kind: FontNoteKind;
  readonly subject: string;
  readonly file: string | undefined;
  readonly line: number | undefined;
  readonly count: number;
}

export interface FontPlan {
  readonly changes: readonly FontChangeView[];
  readonly notes: readonly FontNote[];
}

export const FONT_ERROR_CODES = [
  'changed',
  'invalid',
  'blocked',
  'needs-permission',
  'exists',
  'variable-taken',
  'unusual-config',
  'unusual-head',
  'staged-gone',
  'not-found',
  'unreadable',
  'undo-gone',
  'filesystem',
  'set-in-code',
  'last-weight',
  'online-unreachable',
  'online-unexpected',
  'nothing-to-recover',
] as const;
export type FontErrorCode = (typeof FONT_ERROR_CODES)[number];

export interface FontError {
  readonly code: FontErrorCode;
}

export type FontsResult<T> = Result<T, FontError>;

export interface FontsChanged {
  readonly state: FontsState;
  readonly undo: string | undefined;
}

export interface FontInspectRequest {
  readonly paths: readonly string[];
  readonly projectFiles: readonly string[];
}

export interface FontRevertRequest {
  readonly token: string;
  readonly direction: 'undo' | 'redo';
}


export function oneOf<const T extends readonly string[]>(values: T): (input: unknown) => T[number] {
  return (input) => {
    const found = values.find((value) => value === input);
    if (found === undefined) {
      throw new Error('Unexpected value');
    }
    return found;
  };
}

export function bounded<T>(max: number, parse: (input: unknown) => T): (input: unknown) => readonly T[] {
  return (input) => {
    const values = list(parse)(input);
    if (values.length > max) {
      throw new Error('A list is too long');
    }
    return values;
  };
}

export function familyName(input: unknown): string {
  const value = text(input);
  if (!isFamilyName(value)) {
    throw new Error('A family name is short plain text');
  }
  return value;
}

export function cssVariable(input: unknown): string {
  const value = text(input);
  if (!isCssVariable(value)) {
    throw new Error('A CSS variable starts with -- and holds letters, digits and dashes');
  }
  return value;
}

export function projectFile(input: unknown): string {
  const value = pathText(input);
  if (
    value.length === 0 ||
    value.length > 500 ||
    value.startsWith('/') ||
    value.includes('\\') ||
    value.split('/').some((part) => part === '..' || part === '')
  ) {
    throw new Error('A file is a path inside the project');
  }
  return value;
}

function weightText(input: unknown): string {
  const value = text(input);
  const match = /^(\d{1,4})(?: (\d{1,4}))?$/.exec(value);
  const low = Number(match?.[1]);
  const high = match?.[2] === undefined ? low : Number(match[2]);
  if (match === null || !(low >= 1 && high <= 1000 && low <= high)) {
    throw new Error('A weight is 1 to 1000, or a range of them');
  }
  return value;
}

export function onlineWeight(input: unknown): number {
  const value = count(input);
  if (value < 100 || value > 900 || value % 100 !== 0) {
    throw new Error('An online weight is a hundred from 100 to 900');
  }
  return value;
}

function subset(input: unknown): string {
  const value = text(input);
  if (!/^[a-z][a-z0-9-]{0,40}$/.test(value)) {
    throw new Error('A character set is a short lowercase name');
  }
  return value;
}

export const parseUploadFace = (input: unknown): UploadFace => {
  const value = record(input);
  return { token: digest(value['token']), weight: weightText(value['weight']), style: oneOf(FONT_STYLES)(value['style']) };
};

export function parseFontSource(input: unknown): FontSource {
  const value = record(input);
  const kind = oneOf(['upload', 'online'])(value['kind']);
  if (kind === 'upload') {
    const faces = bounded(FONT_LIMITS.batchFilesMax, parseUploadFace)(value['faces']);
    if (faces.length === 0) {
      throw new Error('An upload has at least one file');
    }
    return { kind, faces };
  }
  const weights = bounded(9, onlineWeight)(value['weights']);
  const provider = oneOf(ONLINE_PROVIDERS)(value['provider']);
  const spec = FONT_PROVIDER_SPECS[provider];
  const subsets = spec.subsets ? bounded(FONT_LIMITS.valuesMax, subset)(value['subsets']) : [];
  if (weights.length === 0) {
    throw new Error('An online font has a weight');
  }
  if (spec.subsets && subsets.length === 0) {
    throw new Error('An online font of this provider has a character set');
  }
  const italic = spec.italic && boolean(value['italic']);
  const shared = { kind, weights, italic, subsets } as const;
  return { ...shared, ...parseOnlineChoice(provider, value) };
}

export function parseOnlineChoice(provider: OnlineProvider, value: Readonly<Record<string, unknown>>): OnlineChoice {
  switch (provider) {
    case 'adobe': {
      const project = text(value['project']);
      if (!isAdobeProjectId(project)) {
        throw new Error('An Adobe Fonts project ID is short lowercase letters and digits');
      }
      return { provider, project };
    }
    case 'npm': {
      const name = text(value['package']);
      if (!isPackageName(name)) {
        throw new Error('A package is an npm package name');
      }
      return { provider, package: name };
    }
    case 'google':
    case 'fontsource':
    case 'bunny':
    case 'fontshare':
    case 'googleicons':
      return { provider };
    default: {
      const exhaustive: never = provider;
      return exhaustive;
    }
  }
}

export function parseFontSetupRequest(input: unknown): FontSetupRequest {
  const value = record(input);
  return {
    revision: digest(value['revision']),
    family: familyName(value['family']),
    cssVariable: cssVariable(value['cssVariable']),
    fallback: oneOf(FALLBACKS)(value['fallback']),
    preload: boolean(value['preload']),
    head: optional(projectFile)(value['head']),
    source: parseFontSource(value['source']),
  };
}

function absolutePath(input: unknown): string {
  const value = pathText(input);
  if (!/^(?:\/|[A-Za-z]:[\\/]|\\\\)/.test(value)) {
    throw new Error('A chosen file is an absolute path');
  }
  return value;
}

export function parseFontInspectRequest(input: unknown): FontInspectRequest {
  const value = record(input);
  const paths = bounded(FONT_LIMITS.batchFilesMax * 4, absolutePath)(value['paths']);
  const projectFiles = value['projectFiles'] === undefined ? [] : bounded(FONT_LIMITS.batchFilesMax, projectFile)(value['projectFiles']);
  if (paths.length + projectFiles.length > FONT_LIMITS.batchFilesMax * 4) {
    throw new Error('Too many files at once');
  }
  return { paths, projectFiles };
}

export function parseFontRevertRequest(input: unknown): FontRevertRequest {
  const value = record(input);
  const token = text(value['token']);
  if (!/^[A-Za-z0-9-]{1,64}$/.test(token)) {
    throw new Error('Unknown undo step');
  }
  return { token, direction: oneOf(['undo', 'redo'])(value['direction']) };
}

export const parseFontFormat = oneOf(FONT_FORMATS);

export function parseProviderDetail(input: unknown): ProviderDetail {
  if (input === undefined) {
    return { kind: 'none' };
  }
  const value = record(input);
  const kind = oneOf(PROVIDER_DETAIL_KINDS)(value['kind']);
  switch (kind) {
    case 'none':
    case 'code':
      return { kind };
    case 'adobe': {
      const projects = bounded(ADOBE_PROJECTS_MAX, text)(value['projects']);
      if (projects.length === 0 || !projects.every(isAdobeProjectId)) {
        throw new Error('An Adobe provider names its web projects');
      }
      return { kind, projects };
    }
    case 'npm': {
      const name = optional(text)(value['package']);
      if (name !== undefined && !isPackageName(name)) {
        throw new Error('A package is an npm package name');
      }
      return { kind, package: name };
    }
    default: {
      const exhaustive: never = kind;
      return exhaustive;
    }
  }
}
