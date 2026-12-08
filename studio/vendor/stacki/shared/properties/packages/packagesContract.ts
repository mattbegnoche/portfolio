import { boolean, digest, record, text } from '../../core/boundary';
import type { Digest } from '../../core/brand';
import type { Result } from '../../core/result';
import type { PackageManager } from '../packageManager';
import type { ChangePreview } from '../siteSettings/changePreview';
import type { GlossaryId, PackageGroup } from './packageGlossary';
import { exactVersion, packageName, type PackageSource } from './packageNames';
import { PACKAGES_LIMITS } from './packagesLimits';
import type { UpdateKind } from './semver';

export const PACKAGE_SECTIONS = ['dependencies', 'devDependencies'] as const;
export type PackageSection = (typeof PACKAGE_SECTIONS)[number];

export const PACKAGE_USES = ['astro', 'integration', 'adapter', 'config', 'code', 'styles', 'scripts'] as const;
export type PackageUse = (typeof PACKAGE_USES)[number];

export type PackageWarning =
  | { readonly kind: 'not-installed' }
  | { readonly kind: 'mismatch'; readonly installed: string }
  | { readonly kind: 'peer-missing'; readonly peer: string; readonly range: string }
  | { readonly kind: 'peer-mismatch'; readonly peer: string; readonly range: string; readonly installed: string }
  | { readonly kind: 'node'; readonly range: string };

export type LatestState =
  | { readonly kind: 'not-checked' }
  | { readonly kind: 'private' }
  | { readonly kind: 'failed' }
  | { readonly kind: 'checked'; readonly version: string; readonly update: UpdateKind; readonly deprecated: boolean };

export const ADVISORY_SEVERITIES = ['low', 'moderate', 'high', 'critical'] as const;
export type AdvisorySeverity = (typeof ADVISORY_SEVERITIES)[number];

export interface Advisory {
  readonly id: number;
  readonly package: string;
  readonly version: string;
  readonly title: string;
  readonly severity: AdvisorySeverity;
  readonly range: string;
  readonly direct: boolean;
  readonly fixKnown: boolean | undefined;
}

export const PART_KINDS = ['subpath', 'binding', 'plugin'] as const;
export type PartKind = (typeof PART_KINDS)[number];

export interface UseSpot {
  readonly line: number;
  readonly column: number;
}

export interface UseFile {
  readonly path: string;
  readonly spots: readonly UseSpot[];
}

export interface PackagePart {
  readonly name: string;
  readonly kind: PartKind;
  readonly files: readonly UseFile[];
  readonly filesMore: number;
  readonly missing: boolean;
}

export interface PackageRow {
  readonly name: string;
  readonly section: PackageSection;
  readonly wanted: string;
  readonly installed: string | undefined;
  readonly source: PackageSource;
  readonly group: PackageGroup;
  readonly glossary: GlossaryId | undefined;
  readonly description: string | undefined;
  readonly uses: readonly PackageUse[];
  readonly useFiles: readonly UseFile[];
  readonly useFilesMore: number;
  readonly parts: readonly PackagePart[];
  readonly warnings: readonly PackageWarning[];
  readonly latest: LatestState;
  readonly integration: boolean;
}

export const CHANGE_BLOCKS = [
  'no-manifest',
  'manifest-unreadable',
  'not-npm',
  'no-lockfile',
  'lock-conflict',
  'lock-unreadable',
  'workspace',
  'not-installed',
  'tool-missing',
] as const;
export type ChangeBlock = (typeof CHANGE_BLOCKS)[number];

export const PACKAGE_FILES_STATES = ['clean', 'changed', 'no-history'] as const;
export type PackageFilesState = (typeof PACKAGE_FILES_STATES)[number];

export const LOCK_READS = ['read', 'partial', 'binary', 'unreadable', 'missing'] as const;
export type LockRead = (typeof LOCK_READS)[number];

export interface ManagerFacts {
  readonly manager: PackageManager;
  readonly source: 'field' | 'lockfile' | 'none';
  readonly lockfile: string | undefined;
  readonly lockRead: LockRead;
  readonly conflicts: readonly PackageManager[];
  readonly workspace: boolean;
  readonly installed: boolean;
  readonly toolVersion: string | undefined;
}

export interface NodeFacts {
  readonly installed: string | undefined;
  readonly astroNeeds: string | undefined;
}

export interface AstroFacts {
  readonly installed: string | undefined;
  readonly wanted: string | undefined;
  readonly latest: string | undefined;
}

export const CONSENT_STATES = ['unasked', 'allowed', 'declined'] as const;
export type ConsentState = (typeof CONSENT_STATES)[number];
export type OnlineCheck = 'updates' | 'security';

export interface OnlineFacts {
  readonly updates: ConsentState;
  readonly security: ConsentState;
  readonly updatesCheckedAt: number | undefined;
  readonly updatesFailed: boolean;
  readonly securityCheckedAt: number | undefined;
  readonly securityFailed: boolean;
  readonly advisories: readonly Advisory[];
  readonly advisoriesMore: number;
  readonly securitySkipped: number;
}

export interface PackageUpdate {
  readonly name: string;
  readonly version: string;
}

export type PackageChange =
  | { readonly kind: 'add'; readonly name: string; readonly version: string; readonly section: PackageSection; readonly integration: boolean }
  | { readonly kind: 'update'; readonly name: string; readonly version: string }
  | { readonly kind: 'update-many'; readonly updates: readonly PackageUpdate[] }
  | { readonly kind: 'remove'; readonly name: string };

export function changeNames(change: PackageChange): readonly string[] {
  switch (change.kind) {
    case 'add':
    case 'update':
    case 'remove':
      return [change.name];
    case 'update-many':
      return change.updates.map((update) => update.name);
    default: {
      const exhaustive: never = change;
      return exhaustive;
    }
  }
}

export const JOB_PHASES = ['saving', 'installing', 'configuring', 'building', 'restoring', 'checking'] as const;
export type JobPhase = (typeof JOB_PHASES)[number];
export const JOB_KINDS = ['add', 'update', 'update-many', 'remove', 'undo', 'redo'] as const;
export type JobKind = (typeof JOB_KINDS)[number];
export type FailureReason = 'install-failed' | 'build-failed' | 'config-failed' | 'cancelled' | 'timeout' | 'save-failed';

export type JobOutcome =
  | { readonly kind: 'kept'; readonly undo: string | undefined; readonly build: 'passed' | 'skipped' }
  | { readonly kind: 'restored'; readonly reason: FailureReason; readonly buildBefore: 'passed' | 'failed' | 'not-checked' }
  | { readonly kind: 'recovery'; readonly reason: FailureReason; readonly files: readonly string[] }
  | { readonly kind: 'reverted' };

export type PackageJob =
  | {
      readonly id: string;
      readonly kind: JobKind;
      readonly name: string;
      readonly count: number;
      readonly state: 'running';
      readonly phase: JobPhase;
      readonly startedAt: number;
    }
  | {
      readonly id: string;
      readonly kind: JobKind;
      readonly name: string;
      readonly count: number;
      readonly state: 'finished';
      readonly outcome: JobOutcome;
      readonly startedAt: number;
    };

export interface JobStatus {
  readonly job: PackageJob | undefined;
  readonly log: string;
}

export interface PackagesState {
  readonly revision: Digest;
  readonly manifest: 'read' | 'missing' | 'unreadable';
  readonly manager: ManagerFacts;
  readonly node: NodeFacts;
  readonly astro: AstroFacts;
  readonly packages: readonly PackageRow[];
  readonly packagesMore: number;
  readonly block: ChangeBlock | undefined;
  readonly packageFiles: PackageFilesState;
  readonly online: OnlineFacts;
  readonly usesComplete: boolean;
  readonly canRun: boolean;
}

export interface SearchHit {
  readonly name: string;
  readonly version: string;
  readonly description: string | undefined;
  readonly published: string | undefined;
  readonly publisher: string | undefined;
  readonly maintainers: number;
  readonly downloadsWeekly: number | undefined;
  readonly license: string | undefined;
  readonly integration: boolean;
}

export interface PackageDetails {
  readonly name: string;
  readonly version: string;
  readonly description: string | undefined;
  readonly license: string | undefined;
  readonly unpackedBytes: number | undefined;
  readonly maintainers: readonly string[];
  readonly maintainersCount: number;
  readonly published: string | undefined;
  readonly firstPublished: string | undefined;
  readonly downloadsWeekly: number | undefined;
  readonly installScripts: boolean;
  readonly deprecated: boolean;
  readonly integration: boolean;
  readonly nodeRange: string | undefined;
  readonly peers: readonly { readonly name: string; readonly range: string }[];
  readonly homepage: string | undefined;
  readonly repository: string | undefined;
  readonly readme: string | undefined;
}

export interface PackagesPlan {
  readonly digest: Digest;
  readonly change: PackageChange;
  readonly targets: readonly string[];
  readonly command: string;
  readonly files: readonly ChangePreview[];
  readonly major: boolean;
  readonly integration: 'none' | 'added' | 'code';
  readonly snippet: string | undefined;
  readonly savePoint: 'will-save' | 'clean' | 'no-history';
  readonly uses: readonly PackageUse[];
  readonly useFiles: readonly string[];
}

export const PACKAGES_ERROR_CODES = [
  'changed',
  'invalid',
  'blocked',
  'needs-permission',
  'busy',
  'package-files-changed',
  'not-found',
  'in-use',
  'offline',
  'registry',
  'consent-needed',
  'undo-gone',
  'filesystem',
] as const;
export type PackagesErrorCode = (typeof PACKAGES_ERROR_CODES)[number];

export interface PackagesError {
  readonly code: PackagesErrorCode;
}

export type PackagesResult<T> = Result<T, PackagesError>;

export type ScriptsChoice = 'blocked' | 'allowed';

export interface PackagesChangeRequest {
  readonly revision: Digest;
  readonly change: PackageChange;
  readonly scripts: ScriptsChoice;
}

export type PackagesStartRequest =
  | { readonly kind: 'change'; readonly request: PackagesChangeRequest; readonly plan: Digest }
  | { readonly kind: 'revert'; readonly token: string; readonly direction: 'undo' | 'redo' };


function oneOf<const T extends readonly string[]>(values: T, input: unknown, what: string): T[number] {
  const found = values.find((value) => value === input);
  if (found === undefined) {
    throw new Error(`Unknown ${what}`);
  }
  return found;
}

export function parsePackageSection(input: unknown): PackageSection {
  return oneOf(PACKAGE_SECTIONS, input, 'package section');
}

function parsePackageUpdates(input: unknown): readonly PackageUpdate[] {
  if (!Array.isArray(input)) {
    throw new Error('Update all names a list of packages');
  }
  const items: readonly unknown[] = input;
  if (items.length < 2 || items.length > PACKAGES_LIMITS.updateNamesMax) {
    throw new Error('Update all names two or more packages');
  }
  const updates = items.map((item) => {
    const entry = record(item);
    return { name: packageName(entry['name']), version: exactVersion(entry['version']) };
  });
  if (new Set(updates.map((update) => update.name)).size !== updates.length) {
    throw new Error('Update all names each package once');
  }
  return updates;
}

export function parsePackageChange(input: unknown): PackageChange {
  const value = record(input);
  const kind = oneOf(['add', 'update', 'update-many', 'remove'] as const, value['kind'], 'change');
  if (kind === 'update-many') {
    return { kind, updates: parsePackageUpdates(value['updates']) };
  }
  const name = packageName(value['name']);
  switch (kind) {
    case 'add':
      return {
        kind,
        name,
        version: exactVersion(value['version']),
        section: parsePackageSection(value['section']),
        integration: boolean(value['integration']),
      };
    case 'update':
      return { kind, name, version: exactVersion(value['version']) };
    case 'remove':
      return { kind, name };
    default: {
      const exhaustive: never = kind;
      return exhaustive;
    }
  }
}

export function parsePackagesChangeRequest(input: unknown): PackagesChangeRequest {
  const value = record(input);
  return {
    revision: digest(value['revision']),
    change: parsePackageChange(value['change']),
    scripts: oneOf(['blocked', 'allowed'] as const, value['scripts'], 'scripts choice'),
  };
}

export function parseUndoToken(input: unknown): string {
  const token = text(input);
  if (!/^[A-Za-z0-9-]{1,64}$/.test(token)) {
    throw new Error('Unknown undo step');
  }
  return token;
}

export function parsePackagesStartRequest(input: unknown): PackagesStartRequest {
  const value = record(input);
  const kind = oneOf(['change', 'revert'] as const, value['kind'], 'start');
  if (kind === 'change') {
    return { kind, request: parsePackagesChangeRequest(value['request']), plan: digest(value['plan']) };
  }
  return { kind, token: parseUndoToken(value['token']), direction: oneOf(['undo', 'redo'] as const, value['direction'], 'direction') };
}

export function parsePackagesConsentRequest(input: unknown): { readonly check: OnlineCheck; readonly allow: boolean } {
  const value = record(input);
  return { check: oneOf(['updates', 'security'] as const, value['check'], 'check'), allow: boolean(value['allow']) };
}

export function parsePackagesSearchRequest(input: unknown): { readonly text: string } {
  const value = record(input);
  const query = text(value['text']).trim();
  if (query.length === 0 || query.length > PACKAGES_LIMITS.searchCharsMax) {
    throw new Error('A search is 1 to 120 characters');
  }
  return { text: query };
}

export function parsePackagesDetailsRequest(input: unknown): { readonly name: string } {
  return { name: packageName(record(input)['name']) };
}

export interface PackageFlag {
  readonly name: string;
  readonly deprecated: boolean;
}

export function parsePackagesFlagsRequest(input: unknown): { readonly names: readonly string[] } {
  const value = record(input)['names'];
  if (!Array.isArray(value)) {
    throw new Error('Flags are asked for a list of names');
  }
  const items: readonly unknown[] = value;
  if (items.length === 0 || items.length > PACKAGES_LIMITS.searchResultsMax) {
    throw new Error('Flags are asked for 1 to 20 names');
  }
  const names = items.map(packageName);
  if (new Set(names).size !== names.length) {
    throw new Error('Each name is asked for once');
  }
  return { names };
}
