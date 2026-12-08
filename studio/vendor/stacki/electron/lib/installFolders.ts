
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { assert } from '../../shared/core/assert';
import { parseRecord, readJson } from './mainHelpers';

const INSTALL_FOLDERS_MAX = 16;

export function installFolders(projectPath: string, homePath: string = os.homedir()): readonly string[] {
  const chain: string[] = [];
  let nearestPackage: number | undefined;
  let directory = path.resolve(projectPath);
  while (chain.length < INSTALL_FOLDERS_MAX) {
    if (chain.length > 0 && isSameOrAbove(directory, homePath)) {
      break;
    }
    chain.push(directory);
    if (isWorkspaceRoot(directory)) {
      return chain;
    }
    if (nearestPackage === undefined && fs.existsSync(path.join(directory, 'package.json'))) {
      nearestPackage = chain.length;
    }
    const parent = path.dirname(directory);
    if (parent === directory || isRepositoryRoot(directory)) {
      break;
    }
    directory = parent;
  }
  assert(chain.length > 0, 'installFolders: the project itself');
  return chain.slice(0, nearestPackage ?? 1);
}

export function astroManifestPath(projectPath: string, homePath: string = os.homedir()): string | undefined {
  const manifestIn = (directory: string): string => path.join(directory, 'node_modules', 'astro', 'package.json');
  const own = manifestIn(projectPath);
  if (fs.existsSync(own)) {
    return own;
  }
  return installFolders(projectPath, homePath)
    .slice(1)
    .map(manifestIn)
    .find((candidate) => fs.existsSync(candidate));
}

export function usesYarnPlugAndPlay(projectPath: string, homePath: string = os.homedir()): boolean {
  return installFolders(projectPath, homePath).some((directory) => fs.existsSync(path.join(directory, '.pnp.cjs')));
}

function isSameOrAbove(directory: string, homePath: string): boolean {
  const relative = path.relative(directory, path.resolve(homePath));
  if (relative === '') {
    return true;
  }
  return !relative.startsWith('..') && !path.isAbsolute(relative);
}

function isWorkspaceRoot(directory: string): boolean {
  if (fs.existsSync(path.join(directory, 'pnpm-workspace.yaml'))) {
    return true;
  }
  try {
    return parseRecord(readJson(path.join(directory, 'package.json')))['workspaces'] !== undefined;
  } catch {
    return false;
  }
}

function isRepositoryRoot(directory: string): boolean {
  const marker = path.join(directory, '.git');
  try {
    if (fs.statSync(marker).isDirectory()) {
      return true;
    }
    return !/[\\/]modules[\\/]/.test(fs.readFileSync(marker, 'utf8'));
  } catch {
    return false;
  }
}
