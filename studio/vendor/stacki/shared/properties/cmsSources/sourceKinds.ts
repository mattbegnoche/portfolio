import { assert } from '../../core/assert';
import type { MessageKey } from '../i18n/messageRef';

export const CMS_SOURCE_KINDS = ['content-collection', 'data-file', 'connected-cms', 'code-loader', 'csv-file', 'sheet-link', 'rest-api', 'rss-feed'] as const;
export type CmsSourceKind = (typeof CMS_SOURCE_KINDS)[number];

export const GENERATED_SOURCE_KINDS = ['csv-file', 'sheet-link', 'rest-api', 'rss-feed'] as const satisfies readonly CmsSourceKind[];
export type GeneratedSourceKind = (typeof GENERATED_SOURCE_KINDS)[number];

export interface SourceCapabilities {
  readonly editable: boolean;
  readonly refreshable: boolean;
  readonly needsSecret: boolean;
  readonly requiresAstro5: boolean;
}

export type SourceIcon = 'collection' | 'file' | 'cms' | 'code' | 'table' | 'link' | 'globe' | 'feed';

export type FieldTypeMapping = 'schema' | 'column-sniff' | 'item-sniff' | 'fixed-feed' | 'remote-schema';

export type LoaderRule =
  | { readonly kind: 'glob' }
  | { readonly kind: 'file' }
  | { readonly kind: 'stacki-parser'; readonly loaderFile: string }
  | { readonly kind: 'stacki-loader'; readonly loaderName: string; readonly loaderFile: string }
  | { readonly kind: 'any-custom' }
  | { readonly kind: 'not-a-loader' };

export type RecipeFile =
  | { readonly action: 'create-once'; readonly path: string }
  | { readonly action: 'patch-config' }
  | { readonly action: 'create-optional'; readonly path: string };

export interface SourceDescriptor<K extends CmsSourceKind = CmsSourceKind> {
  readonly kind: K;
  readonly labelKey: MessageKey;
  readonly icon: SourceIcon;
  readonly capabilities: SourceCapabilities;
  readonly fieldTypes: FieldTypeMapping;
  readonly loader: LoaderRule;
  readonly recipe: readonly RecipeFile[];
}

export const SOURCE_LOADER_FILES = {
  'csv-file': 'src/loaders/table-file.ts',
  'sheet-link': 'src/loaders/sheet-link.ts',
  'rest-api': 'src/loaders/rest-json.ts',
  'rss-feed': 'src/loaders/stacki-feed.ts',
} as const satisfies Readonly<Record<GeneratedSourceKind, string>>;

export const SOURCE_LOADER_NAMES = {
  'sheet-link': 'stacki-sheet',
  'rest-api': 'stacki-rest',
  'rss-feed': 'stacki-feed',
} as const satisfies Readonly<Record<Exclude<GeneratedSourceKind, 'csv-file'>, string>>;

const LOCAL = { refreshable: false, needsSecret: false } as const;
const CONFIG = { action: 'patch-config' } as const;

export const SOURCE_DESCRIPTORS = {
  'content-collection': {
    kind: 'content-collection',
    labelKey: 'cmsSources.kind.contentCollection',
    icon: 'collection',
    capabilities: { ...LOCAL, editable: true, requiresAstro5: false },
    fieldTypes: 'schema',
    loader: { kind: 'glob' },
    recipe: [],
  },
  'data-file': {
    kind: 'data-file',
    labelKey: 'cmsSources.kind.dataFile',
    icon: 'file',
    capabilities: { ...LOCAL, editable: true, requiresAstro5: false },
    fieldTypes: 'schema',
    loader: { kind: 'file' },
    recipe: [],
  },
  'connected-cms': {
    kind: 'connected-cms',
    labelKey: 'cmsSources.kind.connectedCms',
    icon: 'cms',
    capabilities: { editable: true, refreshable: false, needsSecret: true, requiresAstro5: false },
    fieldTypes: 'remote-schema',
    loader: { kind: 'not-a-loader' },
    recipe: [],
  },
  'code-loader': {
    kind: 'code-loader',
    labelKey: 'cmsSources.kind.codeLoader',
    icon: 'code',
    capabilities: { ...LOCAL, editable: false, requiresAstro5: true },
    fieldTypes: 'schema',
    loader: { kind: 'any-custom' },
    recipe: [],
  },
  'csv-file': {
    kind: 'csv-file',
    labelKey: 'cmsSources.kind.csvFile',
    icon: 'table',
    capabilities: { ...LOCAL, editable: true, requiresAstro5: true },
    fieldTypes: 'column-sniff',
    loader: { kind: 'stacki-parser', loaderFile: SOURCE_LOADER_FILES['csv-file'] },
    recipe: [{ action: 'create-once', path: SOURCE_LOADER_FILES['csv-file'] }, CONFIG, { action: 'create-optional', path: 'src/data/<name>.csv' }],
  },
  'sheet-link': {
    kind: 'sheet-link',
    labelKey: 'cmsSources.kind.sheetLink',
    icon: 'link',
    capabilities: { editable: false, refreshable: true, needsSecret: false, requiresAstro5: true },
    fieldTypes: 'column-sniff',
    loader: { kind: 'stacki-loader', loaderName: SOURCE_LOADER_NAMES['sheet-link'], loaderFile: SOURCE_LOADER_FILES['sheet-link'] },
    recipe: [{ action: 'create-once', path: SOURCE_LOADER_FILES['csv-file'] }, { action: 'create-once', path: SOURCE_LOADER_FILES['sheet-link'] }, CONFIG],
  },
  'rest-api': {
    kind: 'rest-api',
    labelKey: 'cmsSources.kind.restApi',
    icon: 'globe',
    capabilities: { editable: false, refreshable: true, needsSecret: true, requiresAstro5: true },
    fieldTypes: 'item-sniff',
    loader: { kind: 'stacki-loader', loaderName: SOURCE_LOADER_NAMES['rest-api'], loaderFile: SOURCE_LOADER_FILES['rest-api'] },
    recipe: [{ action: 'create-once', path: SOURCE_LOADER_FILES['rest-api'] }, CONFIG],
  },
  'rss-feed': {
    kind: 'rss-feed',
    labelKey: 'cmsSources.kind.rssFeed',
    icon: 'feed',
    capabilities: { editable: false, refreshable: true, needsSecret: false, requiresAstro5: true },
    fieldTypes: 'fixed-feed',
    loader: { kind: 'stacki-loader', loaderName: SOURCE_LOADER_NAMES['rss-feed'], loaderFile: SOURCE_LOADER_FILES['rss-feed'] },
    recipe: [{ action: 'create-once', path: SOURCE_LOADER_FILES['rss-feed'] }, CONFIG],
  },
} as const satisfies { readonly [K in CmsSourceKind]: SourceDescriptor<K> };

export function sourceDescriptor<K extends CmsSourceKind>(kind: K): (typeof SOURCE_DESCRIPTORS)[K] {
  const descriptor = SOURCE_DESCRIPTORS[kind];
  assert(descriptor.kind === kind, 'A source descriptor is filed under its own kind');
  return descriptor;
}

export function isCmsSourceKind(input: unknown): input is CmsSourceKind {
  return typeof input === 'string' && CMS_SOURCE_KINDS.some((kind) => kind === input);
}

export function isGeneratedSourceKind(kind: CmsSourceKind): kind is GeneratedSourceKind {
  return GENERATED_SOURCE_KINDS.some((generated) => generated === kind);
}
