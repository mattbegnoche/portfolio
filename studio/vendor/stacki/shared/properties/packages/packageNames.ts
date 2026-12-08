import { PACKAGES_LIMITS } from './packagesLimits';
import { parseRange, parseVersion } from './semver';

const NAME = /^(?:@[a-z0-9][a-z0-9._~-]*\/)?[a-z0-9][a-z0-9._~-]*$/;

export function packageName(input: unknown): string {
  if (typeof input !== 'string') {
    throw new Error('A package name is text');
  }
  if (input.length === 0 || input.length > PACKAGES_LIMITS.nameCharsMax) {
    throw new Error('A package name is 1 to 214 characters');
  }
  if (!NAME.test(input)) {
    throw new Error('A package name is lowercase letters, digits and . _ ~ -, optionally under a @scope/');
  }
  if (input === 'node_modules' || input === 'favicon.ico') {
    throw new Error('Not a package name');
  }
  return input;
}

export function packageNameOf(input: unknown): string | undefined {
  try {
    return packageName(input);
  } catch {
    return undefined;
  }
}

export function exactVersion(input: unknown): string {
  if (typeof input !== 'string' || input.length > PACKAGES_LIMITS.specCharsMax) {
    throw new Error('A version is short text');
  }
  if (parseVersion(input) === undefined || !/^\d/.test(input) || input.includes('+')) {
    throw new Error('A version is an exact number such as 7.4.13');
  }
  return input;
}

export const PACKAGE_SOURCES = ['registry', 'alias', 'local', 'git', 'workspace', 'link', 'other'] as const;
export type PackageSource = (typeof PACKAGE_SOURCES)[number];

export function sourceOfSpec(spec: string): PackageSource {
  if (spec.startsWith('npm:')) {
    return 'alias';
  }
  if (spec.startsWith('workspace:')) {
    return 'workspace';
  }
  if (spec.startsWith('file:') || spec.startsWith('./') || spec.startsWith('../') || spec.startsWith('/') || spec.startsWith('~/')) {
    return 'local';
  }
  if (spec.startsWith('link:') || spec.startsWith('portal:')) {
    return 'link';
  }
  if (/^(?:git\+|git:|github:|gitlab:|bitbucket:|https?:)/.test(spec) || /^[\w.-]+\/[\w.-]+(?:#.*)?$/.test(spec)) {
    return 'git';
  }
  if (spec === '' || spec === '*' || spec === 'latest' || parseRange(spec) !== undefined) {
    return 'registry';
  }
  return /^[a-z][a-z0-9._-]*$/i.test(spec) ? 'registry' : 'other';
}

export function packageOfSpecifier(specifier: string): string | undefined {
  if (specifier.length === 0 || specifier.length > PACKAGES_LIMITS.specCharsMax) {
    return undefined;
  }
  if (specifier.startsWith('.') || specifier.startsWith('/') || specifier.includes(':') || specifier.startsWith('~') || specifier.startsWith('#')) {
    return undefined;
  }
  const parts = specifier.split('/');
  const name = specifier.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
  return packageNameOf(name);
}
