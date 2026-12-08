
import { assert } from '../../../shared/core/assert';

export type SpecifierKind = 'project' | 'package' | 'outside';

const SEGMENTS_MAX = 64;
const DATA_FILE = /\.(?:json|jsonc|ya?ml|toml|csv|tsv)$/i;

export function specifierKind(fromFile: string, spec: string): SpecifierKind {
  assert(isProjectFile(fromFile), 'specifierKind: the importer is a project-relative file');
  if (spec.length === 0 || spec.includes('\0') || spec.includes('\\')) {
    return 'outside';
  }
  if (spec.startsWith('/') || /^[A-Za-z]:/.test(spec) || /^[a-z][\w+.-]*:\/\//i.test(spec)) {
    return 'outside';
  }
  if (spec.startsWith('.')) {
    const joined = joinedPath(directoryOf(fromFile), spec);
    return joined === undefined ? 'outside' : 'project';
  }
  if (spec.startsWith('@/') || spec.startsWith('~/') || spec.startsWith('#')) {
    return spec.split('/').includes('..') ? 'outside' : 'project';
  }
  return 'package';
}

export function isProjectFile(file: string): boolean {
  if (file.length === 0 || file.startsWith('/') || file.includes('\\') || file.includes('\0') || /^[A-Za-z]:/.test(file)) {
    return false;
  }
  const segments = file.split('/');
  if (segments.length > SEGMENTS_MAX) {
    return false;
  }
  return segments.every((segment) => segment !== '' && segment !== '.' && segment !== '..');
}

export function isDataFile(pathOrSpec: string): boolean {
  return DATA_FILE.test(pathOrSpec.split('?')[0] ?? '');
}

function directoryOf(file: string): string {
  const slash = file.lastIndexOf('/');
  return slash === -1 ? '' : file.slice(0, slash);
}

function joinedPath(base: string, spec: string): string | undefined {
  const out = base === '' ? [] : base.split('/');
  const parts = spec.split('/');
  if (parts.length > SEGMENTS_MAX) {
    return undefined;
  }
  for (const part of parts) {
    if (part === '' || part === '.') {
      continue;
    }
    if (part === '..') {
      if (out.length === 0) {
        return undefined;
      }
      out.pop();
    } else {
      out.push(part);
    }
  }
  const joined = out.join('/');
  assert(!joined.split('/').includes('..'), 'joinedPath: a joined path never climbs');
  return joined;
}
