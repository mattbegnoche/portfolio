import * as fs from 'node:fs';
import * as path from 'node:path';
import { assert } from '../../shared/core/assert';

export const ASTRO_CONFIG_SEARCH = ['astro.config.mjs', 'astro.config.js', 'astro.config.ts', 'astro.config.mts'] as const;

const RESOLVED_EXTENSIONS: readonly string[] = ['.mjs', '.js', '.mts', '.ts', '.jsx', '.tsx', '.cjs', '.cts', '.json'];
const SCRIPT_COUNTERPARTS: Readonly<Record<string, readonly string[]>> = {
  '.js': ['.ts', '.tsx'],
  '.mjs': ['.mts'],
  '.cjs': ['.cts'],
  '.jsx': ['.tsx'],
};
const SCRIPT_EXTENSIONS: readonly string[] = ['.mjs', '.js', '.mts', '.ts', '.jsx', '.tsx', '.cjs', '.cts'];
const PACKAGES_FOLDER = 'node_modules';

export function astroConfigFile(projectPath: string): string | undefined {
  assert(path.isAbsolute(projectPath), 'astroConfigFile: the project folder is absolute');
  for (const name of ASTRO_CONFIG_SEARCH) {
    const file = path.join(projectPath, name);
    if (isFile(file)) {
      return file;
    }
  }
  return undefined;
}

export function configImportFiles(configFile: string): readonly string[] {
  assert(path.isAbsolute(configFile), 'configImportFiles: the config is an absolute path');
  const seen = new Set<string>([path.resolve(configFile)]);
  const queue: string[] = [path.resolve(configFile)];
  for (let index = 0; index < queue.length; index++) {
    const file = queue[index];
    assert(file !== undefined, 'configImportFiles: the index is inside the queue');
    if (!SCRIPT_EXTENSIONS.includes(path.extname(file).toLowerCase())) {
      continue;
    }
    const text = readText(file);
    if (text === undefined) {
      continue;
    }
    for (const specifier of localSpecifiers(text)) {
      const target = resolveLocalImport(file, specifier);
      if (target === undefined) {
        continue;
      }
      if (seen.has(target)) {
        continue;
      }
      seen.add(target);
      queue.push(target);
    }
  }
  assert(queue.length === seen.size, 'configImportFiles: each file was queued once');
  return queue.slice(1);
}

export function localSpecifiers(source: string): readonly string[] {
  const code = withoutComments(source);
  const found: string[] = [];
  for (const pattern of SPECIFIER_PATTERNS) {
    for (const match of code.matchAll(pattern)) {
      const specifier = match[2];
      if (specifier === undefined) {
        continue;
      }
      const bare = specifier.replace(/[?#].*$/, '');
      if (bare.length > 0 && !found.includes(bare)) {
        found.push(bare);
      }
    }
  }
  return found;
}

const RELATIVE = String.raw`(\.{1,2}\/[^'"\n]*)`;
const SPECIFIER_PATTERNS: readonly RegExp[] = [
  new RegExp(String.raw`\bfrom\s*(['"])${RELATIVE}\1`, 'g'),
  new RegExp(String.raw`\bimport\s*(['"])${RELATIVE}\1`, 'g'),
  new RegExp(String.raw`\b(?:import|require)\s*\(\s*(['"])${RELATIVE}\1\s*[,)]`, 'g'),
  new RegExp(String.raw`\bnew\s+URL\s*\(\s*(['"])${RELATIVE}\1\s*,\s*import\.meta\.url`, 'g'),
];

export function resolveLocalImport(fromFile: string, specifier: string): string | undefined {
  assert(specifier.startsWith('.'), 'resolveLocalImport: a relative specifier');
  const base = path.resolve(path.dirname(fromFile), specifier);
  for (const candidate of candidatesOf(base)) {
    if (!isFile(candidate)) {
      continue;
    }
    if (insidePackages(candidate)) {
      return undefined;
    }
    return candidate;
  }
  return undefined;
}

function candidatesOf(base: string): readonly string[] {
  const candidates = [base];
  const extension = path.extname(base).toLowerCase();
  const counterparts = SCRIPT_COUNTERPARTS[extension];
  if (counterparts !== undefined) {
    const stem = base.slice(0, base.length - extension.length);
    for (const counterpart of counterparts) {
      candidates.push(stem + counterpart);
    }
  }
  for (const added of RESOLVED_EXTENSIONS) {
    candidates.push(base + added);
  }
  for (const added of RESOLVED_EXTENSIONS) {
    candidates.push(path.join(base, `index${added}`));
  }
  return candidates;
}

function insidePackages(file: string): boolean {
  return file.split(path.sep).includes(PACKAGES_FOLDER);
}

function isFile(file: string): boolean {
  try {
    return fs.statSync(file).isFile();
  } catch {
    return false;
  }
}

function readText(file: string): string | undefined {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return undefined;
  }
}

type ScanState = 'code' | 'line-comment' | 'block-comment' | 'quoted';

const QUOTES: readonly string[] = ["'", '"', '`'];

function commentOpenedBy(character: string, next: string): 'line-comment' | 'block-comment' | undefined {
  if (character !== '/') {
    return undefined;
  }
  if (next === '/') {
    return 'line-comment';
  }
  if (next === '*') {
    return 'block-comment';
  }
  return undefined;
}

function withoutComments(source: string): string {
  let state: ScanState = 'code';
  let quote = '';
  let result = '';
  for (let index = 0; index < source.length; index++) {
    const character = source.charAt(index);
    const next = source.charAt(index + 1);
    switch (state) {
      case 'code': {
        const opened = commentOpenedBy(character, next);
        if (opened === undefined) {
          if (QUOTES.includes(character)) {
            state = 'quoted';
            quote = character;
          }
          result += character;
        } else {
          state = opened;
          result += ' ';
          index++;
        }
        break;
      }
      case 'line-comment': {
        if (character === '\n') {
          state = 'code';
          result += character;
        }
        break;
      }
      case 'block-comment': {
        if (character === '*') {
          if (next === '/') {
            state = 'code';
            index++;
          }
        }
        break;
      }
      case 'quoted': {
        result += character;
        if (character === '\\') {
          result += next;
          index++;
        } else if (character === quote) {
          state = 'code';
        } else if (character === '\n') {
          if (quote !== '`') {
            state = 'code';
          }
        }
        break;
      }
      default: {
        const unreachable: never = state;
        return unreachable;
      }
    }
  }
  return result;
}
