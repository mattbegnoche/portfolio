import { assert } from '../../core/assert';
import { boolean, count, digest, list, object, optional, pathText, record, text } from '../../core/boundary';
import type { Digest } from '../../core/brand';
import type { Result } from '../../core/result';
import { SEO_LIMITS } from './seoLimits';
import { parseRobotsEdit, type RobotsEdit } from './robots/robotsEdits';
import { changeFrequency, parseSitemapEdit, priorityValue, type ChangeFrequency, type SitemapEdit } from './sitemap/sitemapEdits';
import { webAddress } from './seoValues';

export const SEO_TARGETS = ['robots', 'sitemap'] as const;
export type SeoTarget = (typeof SEO_TARGETS)[number];

export const SEO_SOURCE_KINDS = ['public-file', 'endpoint', 'integration', 'emdash', 'build-script', 'redirect'] as const;
export type SeoSourceKind = (typeof SEO_SOURCE_KINDS)[number];

export interface SeoSource {
  readonly kind: SeoSourceKind;
  readonly file: string | undefined;
  readonly name: string;
}

export const SEO_NOTE_CODES = [
  'conflict',
  'site-missing',
  'site-computed',
  'base-path',
  'cloudflare',
  'environments',
  'not-enabled',
  'not-installed',
  'config-unreadable',
] as const;
export type SeoNoteCode = (typeof SEO_NOTE_CODES)[number];

export interface SeoNote {
  readonly code: SeoNoteCode;
  readonly detail: string;
}

export interface SeoPage {
  readonly path: string;
  readonly file: string;
  readonly kind: 'page' | 'dynamic';
}

export const SEO_SETUPS = ['robots-file', 'sitemap-file', 'sitemap-install', 'sitemap-connect'] as const;
export type SeoSetup = (typeof SEO_SETUPS)[number];

export function setupNeedsCode(setup: SeoSetup): boolean {
  return setup === 'sitemap-install' || setup === 'sitemap-connect';
}

export const ROBOTS_EDITING = ['plain', 'route'] as const;
export type RobotsEditing = (typeof ROBOTS_EDITING)[number];
export const ROBOTS_READ_ONLY = ['route-code', 'integration', 'emdash', 'other'] as const;
export type RobotsReadOnly = (typeof ROBOTS_READ_ONLY)[number];

export type RobotsView =
  | {
      readonly kind: 'file';
      readonly file: string;
      readonly text: string;
      readonly editing: RobotsEditing;
      readonly line: number | undefined;
    }
  | {
      readonly kind: 'generated';
      readonly text: string | undefined;
      readonly from: 'config' | 'last-build' | 'none';
      readonly readOnly: RobotsReadOnly;
    }
  | { readonly kind: 'unreadable'; readonly file: string }
  | { readonly kind: 'none' };

export interface SitemapListing {
  readonly url: string;
  readonly lastmod: string | undefined;
  readonly changefreq: string | undefined;
  readonly priority: string | undefined;
}

export type PreviewState = 'in' | 'out' | 'unknown';

export interface PreviewRow {
  readonly url: string;
  readonly path: string;
  readonly state: PreviewState;
  readonly from: 'page' | 'dynamic' | 'extra';
}

export type OptionValue<T> = { readonly kind: 'unset' } | { readonly kind: 'code' } | { readonly kind: 'value'; readonly value: T };

export const SITEMAP_EXCLUDES = ['ready', 'connectable', 'list', 'custom'] as const;
export type SitemapExclude = (typeof SITEMAP_EXCLUDES)[number];

export interface SitemapHiding {
  readonly file: string | undefined;
  readonly list: string | undefined;
  readonly readers: readonly string[];
}

export interface IntegrationView {
  readonly kind: 'integration';
  readonly exclude: SitemapExclude;
  readonly rules: readonly string[];
  readonly hiding: SitemapHiding;
  readonly extra: 'settings' | 'config' | 'none' | 'code';
  readonly extraUrls: readonly string[];
  readonly changefreq: OptionValue<ChangeFrequency>;
  readonly priority: OptionValue<number>;
  readonly custom: readonly string[];
  readonly address: string | undefined;
  readonly preview: readonly PreviewRow[];
  readonly accuracy: 'exact' | 'estimate';
}

export type SitemapView =
  | {
      readonly kind: 'file';
      readonly file: string;
      readonly root: 'urlset' | 'sitemapindex';
      readonly entries: readonly SitemapListing[];
      readonly total: number;
      readonly files: readonly string[];
    }
  | IntegrationView
  | { readonly kind: 'generated' }
  | { readonly kind: 'unreadable'; readonly file: string }
  | { readonly kind: 'none' };

export interface SeoCodeFile {
  readonly file: string;
  readonly writable: boolean;
}

export interface LastBuild {
  readonly urls: readonly string[];
  readonly total: number;
}

export interface SeoStateBase {
  readonly revision: Digest;
  readonly site: string | undefined;
  readonly base: string;
  readonly sources: readonly SeoSource[];
  readonly notes: readonly SeoNote[];
  readonly pages: readonly SeoPage[];
  readonly setups: readonly SeoSetup[];
  readonly codeFiles: readonly SeoCodeFile[];
}

export const SITEMAP_ORIGINS = ['integration', 'file', 'endpoint'] as const;
export type SitemapOrigin = (typeof SITEMAP_ORIGINS)[number];

export const SITEMAP_DETECTED_MAX = 3;

export type SitemapDetection =
  | { readonly kind: 'none' }
  | { readonly kind: 'found'; readonly origin: SitemapOrigin; readonly files: readonly string[]; readonly addresses: readonly string[] };

export type SeoState =
  | (SeoStateBase & { readonly target: 'robots'; readonly view: RobotsView; readonly sitemap: SitemapDetection })
  | (SeoStateBase & { readonly target: 'sitemap'; readonly view: SitemapView; readonly lastBuild: LastBuild | undefined });

export type RobotsState = Extract<SeoState, { readonly target: 'robots' }>;
export type SitemapState = Extract<SeoState, { readonly target: 'sitemap' }>;

export const SEO_ERROR_CODES = [
  'changed',
  'not-found',
  'invalid',
  'unreadable',
  'too-large',
  'denied',
  'needs-code',
  'config-desktop',
  'unusual-config',
  'site-required',
  'exists',
  'install-failed',
  'busy',
  'undo-gone',
  'filesystem',
] as const;
export type SeoErrorCode = (typeof SEO_ERROR_CODES)[number];

export interface SeoError {
  readonly code: SeoErrorCode;
}

export interface SeoPlanned {
  readonly file: string;
  readonly before: string;
  readonly after: string;
}

export interface SeoChanged {
  readonly state: SeoState;
  readonly undo: string | undefined;
  readonly planned: SeoPlanned | undefined;
  readonly plannedMore?: readonly SeoPlanned[];
}

export interface SeoSourceText {
  readonly file: string;
  readonly text: string;
  readonly revision: Digest;
  readonly writable: boolean;
}

export type SeoResult<T> = Result<T, SeoError>;

export type SeoChangeRequest =
  | { readonly target: 'robots'; readonly revision: Digest; readonly file: string | undefined; readonly dryRun: boolean; readonly edit: RobotsEdit }
  | { readonly target: 'sitemap'; readonly revision: Digest; readonly file: string | undefined; readonly dryRun: boolean; readonly edit: SitemapEdit };

export interface SeoReadRequest {
  readonly target: SeoTarget;
  readonly file: string | undefined;
}

export interface SeoSetupRequest {
  readonly target: SeoTarget;
  readonly setup: SeoSetup;
  readonly revision: Digest;
  readonly site: string | undefined;
}

export interface SeoSaveRequest {
  readonly target: SeoTarget;
  readonly file: string;
  readonly revision: Digest;
  readonly text: string;
}

export interface SeoRevertRequest {
  readonly token: string;
  readonly direction: 'undo' | 'redo';
}

export function parseSeoTarget(input: unknown): SeoTarget {
  const found = SEO_TARGETS.find((target) => target === input);
  if (found === undefined) {
    throw new Error('Unknown editor');
  }
  return found;
}

function seoFile(input: unknown): string {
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

function sourceText(input: unknown): string {
  const value = text(input);
  if (value.length > SEO_LIMITS.fileCharsMax) {
    throw new Error('The file is too large');
  }
  if (value.includes('\0')) {
    throw new Error('The file is not text');
  }
  return value;
}

export function parseSeoReadRequest(input: unknown): SeoReadRequest {
  const value = record(input);
  return { target: parseSeoTarget(value['target']), file: optional(seoFile)(value['file']) };
}

export function parseSeoChangeRequest(input: unknown): SeoChangeRequest {
  const value = record(input);
  const target = parseSeoTarget(value['target']);
  const shared = { revision: digest(value['revision']), file: optional(seoFile)(value['file']), dryRun: boolean(value['dryRun']) };
  return target === 'robots' ? { target, ...shared, edit: parseRobotsEdit(value['edit']) } : { target, ...shared, edit: parseSitemapEdit(value['edit']) };
}

export function parseSeoSetupRequest(input: unknown): SeoSetupRequest {
  const value = record(input);
  const setup = SEO_SETUPS.find((each) => each === value['setup']);
  if (setup === undefined) {
    throw new Error('Unknown setup');
  }
  const target = parseSeoTarget(value['target']);
  if (setup.startsWith('robots') !== (target === 'robots')) {
    throw new Error('The setup belongs to the other editor');
  }
  return { target, setup, revision: digest(value['revision']), site: optional(webAddress)(value['site']) };
}

export function parseSeoSourceRequest(input: unknown): { readonly target: SeoTarget; readonly file: string } {
  const value = record(input);
  return { target: parseSeoTarget(value['target']), file: seoFile(value['file']) };
}

export function parseSeoSaveRequest(input: unknown): SeoSaveRequest {
  const value = record(input);
  return { target: parseSeoTarget(value['target']), file: seoFile(value['file']), revision: digest(value['revision']), text: sourceText(value['text']) };
}

export function parseSeoRevertRequest(input: unknown): SeoRevertRequest {
  const value = record(input);
  const token = text(value['token']);
  if (!/^[A-Za-z0-9-]{1,64}$/.test(token)) {
    throw new Error('Unknown undo step');
  }
  const direction = value['direction'];
  if (direction !== 'undo' && direction !== 'redo') {
    throw new Error('Undo or redo');
  }
  return { token, direction };
}


function oneOf<const T extends readonly string[]>(values: T): (input: unknown) => T[number] {
  return (input) => {
    const found = values.find((value) => value === input);
    if (found === undefined) {
      throw new Error('Unexpected value in a reply');
    }
    return found;
  };
}

function bounded<T>(max: number, parse: (input: unknown) => T): (input: unknown) => readonly T[] {
  return (input) => {
    const values = list(parse)(input);
    if (values.length > max) {
      throw new Error('A reply list is too long');
    }
    return values;
  };
}

const maybeText = optional(text);
const texts = bounded(SEO_LIMITS.entriesShownMax, text);

export function parseSitemapDetection(input: unknown): SitemapDetection {
  const value = record(input);
  const kind = oneOf(['none', 'found'])(value['kind']);
  if (kind === 'none') {
    return { kind };
  }
  const files = bounded(SITEMAP_DETECTED_MAX, pathText)(value['files']);
  const addresses = bounded(SITEMAP_DETECTED_MAX, webAddress)(value['addresses']);
  if (files.length === 0) {
    throw new Error('A found sitemap names a file');
  }
  if (addresses.length !== 0 && addresses.length !== files.length) {
    throw new Error('A found sitemap has an address for every file, or none without a site address');
  }
  return { kind, origin: oneOf(SITEMAP_ORIGINS)(value['origin']), files, addresses };
}

const parseSource = object({ kind: oneOf(SEO_SOURCE_KINDS), file: maybeText, name: text });
const parseNote = object({ code: oneOf(SEO_NOTE_CODES), detail: text });
const parsePage = object({ path: text, file: text, kind: oneOf(['page', 'dynamic']) });
const parseCodeFile = object({ file: text, writable: boolean });
const parseListing = object({ url: text, lastmod: maybeText, changefreq: maybeText, priority: maybeText });
const parsePreviewRow = object({ url: text, path: text, state: oneOf(['in', 'out', 'unknown']), from: oneOf(['page', 'dynamic', 'extra']) });

function parseHiding(input: unknown): SitemapHiding {
  const value = record(input);
  return { file: optional(seoFile)(value['file']), list: maybeText(value['list']), readers: bounded(SEO_LIMITS.sourcesMax, seoFile)(value['readers']) };
}

function parseOption<T>(parse: (input: unknown) => T): (input: unknown) => OptionValue<T> {
  return (input) => {
    const value = record(input);
    const kind = oneOf(['unset', 'code', 'value'])(value['kind']);
    return kind === 'value' ? { kind, value: parse(value['value']) } : { kind };
  };
}

function robotsEditing(value: Readonly<Record<string, unknown>>): { readonly editing: RobotsEditing; readonly line: number | undefined } {
  const editing = oneOf(ROBOTS_EDITING)(value['editing']);
  const line = optional(count)(value['line']);
  if (editing === 'plain') {
    if (line !== undefined) {
      throw new Error('A public robots.txt has no code line');
    }
    return { editing, line: undefined };
  }
  if (line === undefined || line < 1) {
    throw new Error('An endpoint names the line its rules start on');
  }
  return { editing, line };
}

function parseRobotsView(input: unknown): RobotsView {
  const value = record(input);
  const kind = oneOf(['file', 'generated', 'unreadable', 'none'])(value['kind']);
  switch (kind) {
    case 'file':
      return { kind, file: text(value['file']), text: sourceText(value['text']), ...robotsEditing(value) };
    case 'generated':
      return {
        kind,
        text: maybeText(value['text']),
        from: oneOf(['config', 'last-build', 'none'])(value['from']),
        readOnly: oneOf(ROBOTS_READ_ONLY)(value['readOnly']),
      };
    case 'unreadable':
      return { kind, file: text(value['file']) };
    case 'none':
      return { kind };
    default: {
      const exhaustive: never = kind;
      return exhaustive;
    }
  }
}

function parseSitemapView(input: unknown): SitemapView {
  const value = record(input);
  const kind = oneOf(['file', 'integration', 'generated', 'unreadable', 'none'])(value['kind']);
  switch (kind) {
    case 'file':
      return {
        kind,
        file: text(value['file']),
        root: oneOf(['urlset', 'sitemapindex'])(value['root']),
        entries: bounded(SEO_LIMITS.entriesShownMax, (entry) => {
          const parsed = parseListing(entry);
          return { url: parsed.url, lastmod: parsed.lastmod, changefreq: parsed.changefreq, priority: parsed.priority };
        })(value['entries']),
        total: count(value['total']),
        files: texts(value['files']),
      };
    case 'integration':
      return {
        kind,
        exclude: oneOf(SITEMAP_EXCLUDES)(value['exclude']),
        rules: texts(value['rules']),
        hiding: parseHiding(value['hiding']),
        extra: oneOf(['settings', 'config', 'none', 'code'])(value['extra']),
        extraUrls: texts(value['extraUrls']),
        changefreq: parseOption(changeFrequency)(value['changefreq']),
        priority: parseOption(priorityValue)(value['priority']),
        custom: texts(value['custom']),
        address: maybeText(value['address']),
        preview: bounded(SEO_LIMITS.entriesShownMax, parsePreviewRow)(value['preview']),
        accuracy: oneOf(['exact', 'estimate'])(value['accuracy']),
      };
    case 'unreadable':
      return { kind, file: text(value['file']) };
    case 'generated':
    case 'none':
      return { kind };
    default: {
      const exhaustive: never = kind;
      return exhaustive;
    }
  }
}

export function parseSeoState(input: unknown): SeoState {
  const value = record(input);
  const target = parseSeoTarget(value['target']);
  assert(SEO_TARGETS.includes(target), 'A state belongs to one of the editors');
  const shared: SeoStateBase = {
    revision: digest(value['revision']),
    site: maybeText(value['site']),
    base: text(value['base']),
    sources: bounded(SEO_LIMITS.sourcesMax, (entry) => {
      const parsed = parseSource(entry);
      return { kind: parsed.kind, file: parsed.file, name: parsed.name };
    })(value['sources']),
    notes: bounded(SEO_LIMITS.sourcesMax, parseNote)(value['notes']),
    pages: bounded(SEO_LIMITS.pagesMax, parsePage)(value['pages']),
    setups: bounded(SEO_SETUPS.length, oneOf(SEO_SETUPS))(value['setups']),
    codeFiles: bounded(SEO_LIMITS.sourcesMax, parseCodeFile)(value['codeFiles']),
  };
  assert(shared.base.length > 0, 'A site has a base path, `/` by default');
  if (target === 'robots') {
    return { ...shared, target, view: parseRobotsView(value['view']), sitemap: parseSitemapDetection(value['sitemap']) };
  }
  const build = value['lastBuild'] === undefined ? undefined : record(value['lastBuild']);
  return {
    ...shared,
    target,
    view: parseSitemapView(value['view']),
    lastBuild: build === undefined ? undefined : { urls: texts(build['urls']), total: count(build['total']) },
  };
}

export function parseSeoResult<T>(input: unknown, parse: (value: unknown) => T): SeoResult<T> {
  const value = record(input);
  if (boolean(value['ok'])) {
    return { ok: true, value: parse(value['value']) };
  }
  return { ok: false, error: { code: oneOf(SEO_ERROR_CODES)(record(value['error'])['code']) } };
}

function parsePlanned(input: unknown): SeoPlanned {
  const value = record(input);
  return { file: seoFile(value['file']), before: sourceText(value['before'] ?? ''), after: sourceText(value['after']) };
}

export function parseSeoChanged(input: unknown): SeoChanged {
  const value = record(input);
  const planned = value['planned'] === undefined ? undefined : parsePlanned(value['planned']);
  const more = value['plannedMore'] === undefined ? [] : bounded(SEO_LIMITS.sourcesMax, parsePlanned)(value['plannedMore']);
  return {
    state: parseSeoState(value['state']),
    undo: maybeText(value['undo']),
    planned,
    ...(more.length === 0 ? {} : { plannedMore: more }),
  };
}

export function parseSeoSourceText(input: unknown): SeoSourceText {
  const value = record(input);
  return { file: text(value['file']), text: sourceText(value['text']), revision: digest(value['revision']), writable: boolean(value['writable']) };
}
