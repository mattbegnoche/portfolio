
import type { CmsSourceKind } from '../../../shared/properties/cmsSources/sourceKinds';

export type DataHomeCms = 'sanity' | 'payload';

export type DataHomeRemoteKind = Extract<CmsSourceKind, 'sheet-link' | 'rest-api' | 'rss-feed'>;

export type DataHomeReason =
  | 'literal'
  | 'get-collection'
  | 'groq-query'
  | 'payload-find'
  | 'data-import'
  | 'data-module-literal'
  | 'dynamic'
  | 'unknown-call'
  | 'remote-fetch'
  | 'cms-not-connected'
  | 'unknown-collection'
  | 'prop'
  | 'not-declared'
  | 'package'
  | 'outside-project'
  | 'too-large'
  | 'not-found'
  | 'hops-limit'
  | 'files-limit'
  | 'bytes-limit'
  | 'cycle';

export type DataHome =
  | { readonly kind: 'frontmatter-variable'; readonly name: string; readonly file: string; readonly reason: DataHomeReason }
  | { readonly kind: 'content-collection'; readonly collection: string; readonly file: string; readonly reason: DataHomeReason }
  | {
      readonly kind: 'remote-source';
      readonly collection: string;
      readonly sourceKind: DataHomeRemoteKind;
      readonly file: string;
      readonly reason: DataHomeReason;
    }
  | {
      readonly kind: 'cms';
      readonly system: DataHomeCms;
      readonly connectionId: string;
      readonly collection: string;
      readonly file: string;
      readonly reason: DataHomeReason;
    }
  | {
      readonly kind: 'data-file';
      readonly file: string;
      readonly exportName: string | undefined;
      readonly reason: DataHomeReason;
    }
  | { readonly kind: 'code-only'; readonly file: string; readonly reason: DataHomeReason };

export type DataHomeKind = DataHome['kind'];

export type KnownCollections =
  | { readonly kind: 'known'; readonly list: readonly { readonly name: string; readonly sourceKind: CmsSourceKind | undefined }[] }
  | { readonly kind: 'unknown' };

export interface KnownConnection {
  readonly id: string;
  readonly kind: 'sanity' | 'payload' | 'custom';
}

export interface LoopScope {
  readonly item: string;
  readonly list: string;
}

export interface DataHomeInput {
  readonly name: string;
  readonly file: string;
  readonly frontmatter: string;
  readonly loops: readonly LoopScope[];
  readonly collections: KnownCollections;
  readonly connections: readonly KnownConnection[];
}

export type ModuleRead =
  | { readonly kind: 'read'; readonly file: string; readonly text: string }
  | { readonly kind: 'missing' }
  | { readonly kind: 'too-large' }
  | { readonly kind: 'refused' };

export type ModuleLocation = { readonly kind: 'found'; readonly file: string } | { readonly kind: 'missing' } | { readonly kind: 'refused' };

export interface ModuleReader {
  readonly read: (fromFile: string, spec: string) => Promise<ModuleRead>;
  readonly locate: (fromFile: string, spec: string) => Promise<ModuleLocation>;
}
