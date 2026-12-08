
import { assert } from '../../../../shared/core/assert';

export type PinnedLocation =
  | { readonly kind: 'stylesheet'; readonly path: string; readonly label: string }
  | { readonly kind: 'component'; readonly path: string; readonly label: string }
  | { readonly kind: 'tag'; readonly filePath: string; readonly position: number; readonly scope: TagScope; readonly label: string };

export type TagScope = 'global' | 'scoped';

export interface PinSourceFact {
  readonly key: string;
  readonly order: number;
  readonly origin:
    | { readonly kind: 'file'; readonly path: string }
    | { readonly kind: 'node'; readonly filePath: string | undefined }
    | { readonly kind: 'astro'; readonly path: string };
  readonly tagScope: TagScope | undefined;
}

export type PinResolution =
  | { readonly kind: 'none' }
  | { readonly kind: 'applies'; readonly key: string }
  | { readonly kind: 'not-here'; readonly reason: PinMissReason };

export type PinMissReason =
  | 'unreachable'
  | 'query-elsewhere';

export function pinnedLocationOf(key: string, label: string, sources: readonly PinSourceFact[]): PinnedLocation | undefined {
  const source = sources.find((candidate) => candidate.key === key);
  if (source === undefined) {
    return undefined;
  }
  const origin = source.origin;
  switch (origin.kind) {
    case 'file':
      return { kind: 'stylesheet', path: origin.path, label };
    case 'astro':
      return { kind: 'component', path: origin.path, label };
    case 'node': {
      if (origin.filePath === undefined) {
        return undefined;
      }
      const tags = tagsOf(origin.filePath, sources);
      const position = tags.findIndex((tag) => tag.key === key);
      assert(position >= 0, 'pinnedLocationOf: a tag of the open file is among its tags');
      return { kind: 'tag', filePath: origin.filePath, position, scope: source.tagScope ?? 'scoped', label };
    }
    default: {
      const exhaustive: never = origin;
      return exhaustive;
    }
  }
}

export function resolvePinnedLocation(
  pin: PinnedLocation | undefined,
  input: { readonly sources: readonly PinSourceFact[]; readonly contextSource: string | undefined },
): PinResolution {
  if (pin === undefined) {
    return { kind: 'none' };
  }
  const key = pinnedSourceKey(pin, input.sources);
  if (key === undefined) {
    return { kind: 'not-here', reason: 'unreachable' };
  }
  if (input.contextSource !== undefined) {
    if (input.contextSource !== key) {
      return { kind: 'not-here', reason: 'query-elsewhere' };
    }
  }
  return { kind: 'applies', key };
}

export function pinnedWriteSource(resolution: PinResolution, automaticKey: string): string {
  switch (resolution.kind) {
    case 'applies':
      return resolution.key;
    case 'none':
    case 'not-here':
      return automaticKey;
    default: {
      const exhaustive: never = resolution;
      return exhaustive;
    }
  }
}

export interface PinInventory {
  readonly stylesheetPaths: readonly string[];
  readonly componentPaths: readonly string[];
  readonly openFile: { readonly path: string; readonly tagScopes: readonly TagScope[] } | undefined;
}

export function pinnedLocationGone(pin: PinnedLocation, inventory: PinInventory): boolean {
  switch (pin.kind) {
    case 'stylesheet':
      return listedAndMissing(inventory.stylesheetPaths, pin.path);
    case 'component': {
      const open = inventory.openFile;
      if (open !== undefined) {
        if (open.path === pin.path) {
          return !open.tagScopes.includes('global');
        }
      }
      return listedAndMissing(inventory.componentPaths, pin.path);
    }
    case 'tag': {
      const open = inventory.openFile;
      if (open === undefined) {
        return false;
      }
      if (open.path === pin.filePath) {
        return pin.position >= open.tagScopes.length;
      }
      return false;
    }
    default: {
      const exhaustive: never = pin;
      return exhaustive;
    }
  }
}

export function samePinnedLocation(left: PinnedLocation | undefined, right: PinnedLocation | undefined): boolean {
  if (left === undefined || right === undefined) {
    return left === right;
  }
  switch (left.kind) {
    case 'stylesheet':
    case 'component':
      return right.kind === left.kind && right.path === left.path;
    case 'tag':
      return right.kind === 'tag' && right.filePath === left.filePath && right.position === left.position;
    default: {
      const exhaustive: never = left;
      return exhaustive;
    }
  }
}

function pinnedSourceKey(pin: PinnedLocation, sources: readonly PinSourceFact[]): string | undefined {
  switch (pin.kind) {
    case 'stylesheet':
      return sources.find((source) => source.origin.kind === 'file' && source.origin.path === pin.path)?.key;
    case 'component': {
      const listed = sources.find((source) => source.origin.kind === 'astro' && source.origin.path === pin.path);
      if (listed !== undefined) {
        return listed.key;
      }
      return tagsOf(pin.path, sources).find((tag) => tag.tagScope === 'global')?.key;
    }
    case 'tag': {
      const tags = tagsOf(pin.filePath, sources);
      if (tags.length > 0) {
        return tags[pin.position]?.key;
      }
      if (pin.scope === 'global') {
        return sources.find((source) => source.origin.kind === 'astro' && source.origin.path === pin.filePath)?.key;
      }
      return undefined;
    }
    default: {
      const exhaustive: never = pin;
      return exhaustive;
    }
  }
}

function tagsOf(filePath: string, sources: readonly PinSourceFact[]): PinSourceFact[] {
  return sources.filter((source) => source.origin.kind === 'node' && source.origin.filePath === filePath).sort((left, right) => left.order - right.order);
}

function listedAndMissing(paths: readonly string[], path: string): boolean {
  if (paths.length === 0) {
    return false;
  }
  return !paths.includes(path);
}
