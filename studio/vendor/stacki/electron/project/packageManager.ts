
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { installFolders } from '../lib/installFolders';
import { readJson, parseRecord } from '../lib/mainHelpers';
import { parsePackageManagerField, type PackageManager } from '../../shared/properties/packageManager';

export const PNPM_TOLERATE_IGNORED_BUILDS = '--config.strict-dep-builds=false';

export function installArguments(manager: PackageManager): readonly string[] {
  switch (manager) {
    case 'npm':
      return ['install', '--no-audit', '--no-fund'];
    case 'pnpm':
      return ['install', PNPM_TOLERATE_IGNORED_BUILDS];
    case 'yarn':
    case 'bun':
      return ['install'];
    default: {
      const exhaustive: never = manager;
      return exhaustive;
    }
  }
}

export function detectPackageManager(directory: string, homePath: string = os.homedir()): PackageManager {
  return packageManagerOf(directory, homePath).manager;
}

export interface PackageManagerFinding {
  readonly manager: PackageManager;
  readonly source: 'field' | 'lockfile' | 'none';
  readonly folder: string;
  readonly conflicts: readonly PackageManager[];
}

export function packageManagerOf(directory: string, homePath: string = os.homedir()): PackageManagerFinding {
  for (const folder of detectionFolders(directory, homePath)) {
    const declared = declaredPackageManager(folder);
    const locked = lockfileManagers(folder);
    if (declared !== undefined) {
      return { manager: declared, source: 'field', folder, conflicts: locked.filter((manager) => manager !== declared) };
    }
    const first = locked[0];
    if (first !== undefined) {
      return { manager: first, source: 'lockfile', folder, conflicts: locked.slice(1) };
    }
  }
  return { manager: 'npm', source: 'none', folder: path.resolve(directory), conflicts: [] };
}

export function ancestorsOf(directory: string): readonly string[] {
  let current = path.resolve(directory);
  const chain = [current];
  let parent = path.dirname(current);
  while (parent !== current) {
    current = parent;
    chain.push(current);
    parent = path.dirname(current);
  }
  return chain;
}

const DETECTION_DEPTH_MAX = 16;

export function detectionFolders(directory: string, homePath: string): readonly string[] {
  const install = installFolders(directory, homePath);
  const chain: string[] = [];
  let current = path.resolve(directory);
  for (let depth = 0; depth < DETECTION_DEPTH_MAX; depth += 1) {
    if (depth > 0 && isAtOrAbove(current, homePath)) {
      break;
    }
    chain.push(current);
    if (install.length > 1 && current === install.at(-1)) {
      return chain;
    }
    if (fs.existsSync(path.join(current, '.git'))) {
      return chain;
    }
    const parent = path.dirname(current);
    if (parent === current) {
      break;
    }
    current = parent;
  }
  return install;
}

function isAtOrAbove(directory: string, homePath: string): boolean {
  const relative = path.relative(directory, path.resolve(homePath));
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

function lockfileManagers(directory: string): readonly PackageManager[] {
  const has = (file: string): boolean => fs.existsSync(path.join(directory, file));
  const found: PackageManager[] = [];
  if (has('pnpm-lock.yaml') || has('pnpm-workspace.yaml')) {
    found.push('pnpm');
  }
  if (has('yarn.lock')) {
    found.push('yarn');
  }
  if (has('bun.lockb') || has('bun.lock')) {
    found.push('bun');
  }
  if (has('package-lock.json') || has('npm-shrinkwrap.json')) {
    found.push('npm');
  }
  return found;
}

function declaredPackageManager(directory: string): PackageManager | undefined {
  const manifest = path.join(directory, 'package.json');
  if (!fs.existsSync(manifest)) {
    return undefined;
  }
  try {
    return parsePackageManagerField(parseRecord(readJson(manifest))['packageManager']);
  } catch {
    return undefined;
  }
}
