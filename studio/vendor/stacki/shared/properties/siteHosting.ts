import { assert } from '../core/assert';
import { boolean, count, digest, list, optional, record, text } from '../core/boundary';
import type { Digest } from '../core/brand';
import {
  ADAPTER_PACKAGE_NAMES,
  ADAPTER_PACKAGES,
  parseRenderingAdapter,
  RENDERING_ADAPTERS,
  parseRenderingMode,
  type RenderingAdapter,
  type RenderingMode,
} from './pageRendering';

export const SITE_HOSTING_LIMITS = {
  filesMax: 1,
  textCharsMax: 1_000_000,
  pagesNamedMax: 6,
  pageNameCharsMax: 300,
} as const satisfies Record<string, number>;

export type HostingChange =
  | { readonly kind: 'mode'; readonly mode: RenderingMode }
  | { readonly kind: 'adapter'; readonly adapter: RenderingAdapter; readonly then: 'keep-mode' | 'server' }
  | { readonly kind: 'no-adapter' };

export interface HostingPlanFile {
  readonly file: string;
  readonly before: string;
  readonly after: string;
}

export interface PageList {
  readonly names: readonly string[];
  readonly more: number;
}

export interface HostingImpact {
  readonly serverPages: PageList;
  readonly followPages: PageList;
  readonly needsPaths: PageList;
}

export interface HostingPlan {
  readonly change: HostingChange;
  readonly revision: Digest;
  readonly adapter: RenderingAdapter | undefined;
  readonly fromHost: boolean;
  readonly install: string | undefined;
  readonly removable: string | undefined;
  readonly mode: RenderingMode;
  readonly files: readonly HostingPlanFile[];
  readonly impact: HostingImpact;
}

export interface HostingApplyRequest {
  readonly change: HostingChange;
  readonly revision: Digest;
  readonly removePackage: boolean;
}

export interface HostingFacts {
  readonly hostAdapter: RenderingAdapter | undefined;
}

export interface HostingApplied {
  readonly undo: string;
  readonly packageRemoved: boolean;
}

export function adapterOfPackage(packageName: string): RenderingAdapter | undefined {
  return RENDERING_ADAPTERS.find((adapter) => ADAPTER_PACKAGES[adapter].packageName === packageName);
}


export function parseHostingChange(input: unknown): HostingChange {
  const value = record(input);
  switch (value['kind']) {
    case 'mode':
      return { kind: 'mode', mode: parseRenderingMode(value['mode']) };
    case 'adapter': {
      const then = value['then'];
      if (then !== 'keep-mode' && then !== 'server') {
        throw new Error('Hosting change: an adapter keeps the mode or makes it each visit');
      }
      return { kind: 'adapter', adapter: parseRenderingAdapter(value['adapter']), then };
    }
    case 'no-adapter':
      return { kind: 'no-adapter' };
    default:
      throw new Error('Hosting change: mode, adapter or no-adapter');
  }
}

export function parseHostingApplyRequest(input: unknown): HostingApplyRequest {
  const value = record(input);
  const change = parseHostingChange(value['change']);
  const removePackage = boolean(value['removePackage']);
  if (removePackage && change.kind === 'mode') {
    throw new Error('Hosting change: a mode change removes no package');
  }
  return { change, revision: digest(value['revision']), removePackage };
}

export function parseHostingFacts(input: unknown): HostingFacts {
  const value = record(input);
  return { hostAdapter: optional(parseRenderingAdapter)(value['hostAdapter']) };
}

export function parseHostingApplied(input: unknown): HostingApplied {
  const value = record(input);
  const undo = text(value['undo']);
  if (!/^[A-Za-z0-9-]{1,64}$/.test(undo)) {
    throw new Error('Hosting applied: an undo token');
  }
  return { undo, packageRemoved: boolean(value['packageRemoved']) };
}

function adapterPackage(input: unknown): string {
  const name = text(input);
  if (!ADAPTER_PACKAGE_NAMES.includes(name)) {
    throw new Error('Hosting plan: a package is one of the adapters');
  }
  return name;
}

function parsePlanFile(input: unknown): HostingPlanFile {
  const value = record(input);
  const file = text(value['file']);
  if (file.length === 0 || file.startsWith('/') || file.includes('\\') || file.split('/').includes('..')) {
    throw new Error('Hosting plan: a file is project-relative and /-separated');
  }
  const before = text(value['before']);
  const after = text(value['after']);
  if (before.length > SITE_HOSTING_LIMITS.textCharsMax || after.length > SITE_HOSTING_LIMITS.textCharsMax) {
    throw new Error('Hosting plan: a file exceeds the review limit');
  }
  if (before === after) {
    throw new Error('Hosting plan: a listed file changes');
  }
  return { file, before, after };
}

function parsePageList(input: unknown): PageList {
  const value = record(input);
  const names = list(text)(value['names']);
  if (names.length > SITE_HOSTING_LIMITS.pagesNamedMax) {
    throw new Error('Hosting plan: a few pages are named');
  }
  if (names.some((name) => name.length === 0 || name.length > SITE_HOSTING_LIMITS.pageNameCharsMax)) {
    throw new Error('Hosting plan: a page name is short text');
  }
  return { names, more: count(value['more']) };
}

export function parseHostingPlan(input: unknown): HostingPlan {
  const value = record(input);
  const change = parseHostingChange(value['change']);
  const adapter = optional(parseRenderingAdapter)(value['adapter']);
  const install = optional(adapterPackage)(value['install']);
  const removable = optional(adapterPackage)(value['removable']);
  if (install !== undefined && (adapter === undefined || ADAPTER_PACKAGES[adapter].packageName !== install)) {
    throw new Error('Hosting plan: the package installed is the chosen adapter’s');
  }
  if (change.kind === 'mode' && (install !== undefined || removable !== undefined)) {
    throw new Error('Hosting plan: a mode change installs and removes nothing');
  }
  const files = list(parsePlanFile)(value['files']);
  if (files.length === 0 || files.length > SITE_HOSTING_LIMITS.filesMax) {
    throw new Error('Hosting plan: the config changes');
  }
  assert(files.length <= SITE_HOSTING_LIMITS.filesMax, 'Hosting plan: bounded files');
  const impact = record(value['impact']);
  return {
    change,
    revision: digest(value['revision']),
    adapter,
    fromHost: boolean(value['fromHost']),
    install,
    removable,
    mode: parseRenderingMode(value['mode']),
    files,
    impact: {
      serverPages: parsePageList(impact['serverPages']),
      followPages: parsePageList(impact['followPages']),
      needsPaths: parsePageList(impact['needsPaths']),
    },
  };
}
