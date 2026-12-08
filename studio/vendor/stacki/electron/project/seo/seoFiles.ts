import * as fs from 'node:fs';
import * as path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { assert } from '../../../shared/core/assert';
import { toDigest, type Digest } from '../../../shared/core/brand';
import { SEO_LIMITS } from '../../../shared/properties/seo/seoLimits';

export function textDigest(value: string): Digest {
  return toDigest(createHash('sha256').update(value, 'utf8').digest('hex'));
}

export function projectPath(root: string, relative: string): string | undefined {
  assert(path.isAbsolute(root), 'A project root is absolute');
  const segments = relative.split('/');
  if (relative.length === 0 || relative.includes('\\') || relative.includes('\0') || segments.some((part) => part === '' || part === '.' || part === '..')) {
    return undefined;
  }
  let current = root;
  for (const segment of segments) {
    current = path.join(current, segment);
    try {
      if (fs.lstatSync(current).isSymbolicLink()) {
        return undefined;
      }
    } catch {
    }
  }
  return current;
}

export type FileRead = { readonly kind: 'text'; readonly text: string } | { readonly kind: 'missing' } | { readonly kind: 'unreadable' };

export function readProjectFile(root: string, relative: string): FileRead {
  const absolute = projectPath(root, relative);
  if (absolute === undefined) {
    return { kind: 'unreadable' };
  }
  try {
    const status = fs.statSync(absolute);
    if (!status.isFile() || status.size > SEO_LIMITS.fileCharsMax * 4) {
      return { kind: 'unreadable' };
    }
    const text = fs.readFileSync(absolute, 'utf8');
    return text.length > SEO_LIMITS.fileCharsMax || text.includes('\0') || text.includes('\uFFFD') ? { kind: 'unreadable' } : { kind: 'text', text };
  } catch (error: unknown) {
    const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;
    return code === 'ENOENT' || code === 'ENOTDIR' ? { kind: 'missing' } : { kind: 'unreadable' };
  }
}

export function readWholeProjectFile(root: string, relative: string): FileRead {
  const absolute = projectPath(root, relative);
  if (absolute === undefined) {
    return { kind: 'unreadable' };
  }
  try {
    if (!fs.statSync(absolute).isFile()) {
      return { kind: 'unreadable' };
    }
    const text = fs.readFileSync(absolute, 'utf8');
    return text.includes('\0') || text.includes('\uFFFD') ? { kind: 'unreadable' } : { kind: 'text', text };
  } catch (error: unknown) {
    const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;
    return code === 'ENOENT' || code === 'ENOTDIR' ? { kind: 'missing' } : { kind: 'unreadable' };
  }
}

export function projectText(root: string, relative: string): string | undefined {
  const read = readProjectFile(root, relative);
  return read.kind === 'text' ? read.text : undefined;
}

export interface FolderWalk {
  readonly files: readonly string[];
  readonly truncated: boolean;
}

export function walkProject(root: string, folder: string): FolderWalk {
  const files: string[] = [];
  const queue: { readonly folder: string; readonly depth: number }[] = [{ folder, depth: 0 }];
  let truncated = false;
  for (let index = 0; index < queue.length; index += 1) {
    const next = queue[index];
    assert(next !== undefined, 'The walk reads inside its queue');
    const absolute = projectPath(root, next.folder);
    let entries: fs.Dirent[] = [];
    try {
      entries = absolute === undefined ? [] : fs.readdirSync(absolute, { withFileTypes: true });
    } catch {
      entries = [];
    }
    for (const entry of entries) {
      const relative = `${next.folder}/${entry.name}`;
      if (entry.name.startsWith('.') || entry.name === 'node_modules') {
        continue;
      }
      if (entry.isDirectory()) {
        if (next.depth < SEO_LIMITS.folderDepthMax && queue.length < SEO_LIMITS.filesWalkedMax) {
          queue.push({ folder: relative, depth: next.depth + 1 });
        } else {
          truncated = true;
        }
      } else if (entry.isFile()) {
        files.push(relative);
      }
      if (files.length >= SEO_LIMITS.filesWalkedMax) {
        return { files: files.sort(), truncated: true };
      }
    }
  }
  return { files: files.sort(), truncated };
}

export interface SeoFileChange {
  readonly file: string;
  readonly before: string | undefined;
  readonly after: string | undefined;
}

export function writeProjectFile(root: string, file: string, text: string | undefined): void {
  const absolute = projectPath(root, file);
  assert(absolute !== undefined, 'A written file was checked to be inside the project');
  if (text === undefined) {
    fs.rmSync(absolute, { force: true });
    return;
  }
  fs.mkdirSync(path.dirname(absolute), { recursive: true });
  const temporary = `${absolute}.stacki-${randomUUID()}.tmp`;
  try {
    const mode = fs.existsSync(absolute) ? fs.statSync(absolute).mode : undefined;
    fs.writeFileSync(temporary, text, { encoding: 'utf8', flag: 'wx', ...(mode === undefined ? {} : { mode }) });
    fs.renameSync(temporary, absolute);
  } finally {
    fs.rmSync(temporary, { force: true });
  }
}
