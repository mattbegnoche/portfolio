import { assert } from '../../../shared/core/assert';
import type { VariableFile } from '../../ipc/variablesBridge';

export interface VariableFolder {
  readonly path: string;
  readonly name: string;
  readonly count: number;
  readonly folders: readonly VariableFolder[];
  readonly files: readonly VariableFile[];
}

export type VariableTreeRow =
  | { readonly kind: 'folder'; readonly folder: VariableFolder; readonly depth: number; readonly open: boolean }
  | { readonly kind: 'file'; readonly file: VariableFile; readonly depth: number };

export function variableTreeApplies(files: readonly Pick<VariableFile, 'rel'>[]): boolean {
  const first = files[0];
  if (first === undefined) {
    return false;
  }
  const folder = folderOf(first.rel);
  return files.some((file) => folderOf(file.rel) !== folder);
}

export function buildVariableTree(files: readonly VariableFile[]): VariableFolder {
  const shared = sharedFolderSegments(files);
  const rootPath = shared.join('/');
  const root: FolderDraft = { path: rootPath, name: shared.at(-1) ?? '', folders: new Map(), files: [] };
  const drafts: FolderDraft[] = [root];
  for (const file of files) {
    const segments = file.rel.split('/');
    let folder = root;
    for (let index = shared.length; index < segments.length - 1; index++) {
      const name = segments[index] ?? '';
      let child = folder.folders.get(name);
      if (child === undefined) {
        child = { path: folder.path === '' ? name : `${folder.path}/${name}`, name, folders: new Map(), files: [] };
        folder.folders.set(name, child);
        drafts.push(child);
      }
      folder = child;
    }
    folder.files.push(file);
  }
  const finished = new Map<FolderDraft, VariableFolder>();
  for (let index = drafts.length - 1; index >= 0; index--) {
    const draft = drafts[index];
    assert(draft !== undefined, 'buildVariableTree: a draft at every index');
    const folders = [...draft.folders.values()].map((child) => finishedFolder(finished, child)).sort(byName);
    const count = folders.reduce((sum, child) => sum + child.count, 0) + draft.files.reduce((sum, file) => sum + (file.count ?? 0), 0);
    finished.set(draft, { path: draft.path, name: draft.name, count, folders, files: draft.files });
  }
  return finishedFolder(finished, root);
}

export function variableTreeOpenAtStart(root: VariableFolder, fileCount: number): ReadonlySet<string> {
  const open = new Set<string>();
  const rowsMax = fileCount * 2;
  let rows = root.folders.length + root.files.length;
  let level: readonly VariableFolder[] = root.folders;
  while (level.length > 0) {
    const added = level.reduce((sum, folder) => sum + folder.folders.length + folder.files.length, 0);
    if (rows + added <= rowsMax) {
      rows += added;
      for (const folder of level) {
        open.add(folder.path);
      }
      level = level.flatMap((folder) => folder.folders);
    } else {
      level = [];
    }
  }
  return open;
}

export function variableTreeRows(root: VariableFolder, isOpen: (path: string) => boolean): readonly VariableTreeRow[] {
  const rows: VariableTreeRow[] = [];
  const pending: VariableTreeRow[] = [];
  pushChildren(pending, root, 0, isOpen);
  for (let row = pending.pop(); row !== undefined; row = pending.pop()) {
    rows.push(row);
    if (row.kind === 'folder') {
      if (row.open) {
        pushChildren(pending, row.folder, row.depth + 1, isOpen);
      }
    }
  }
  return rows;
}

export function variableFileFolders(rel: string): readonly string[] {
  const segments = rel.split('/').slice(0, -1);
  return segments.map((_, index) => segments.slice(0, index + 1).join('/'));
}

interface FolderDraft {
  readonly path: string;
  readonly name: string;
  readonly folders: Map<string, FolderDraft>;
  readonly files: VariableFile[];
}

function finishedFolder(finished: ReadonlyMap<FolderDraft, VariableFolder>, draft: FolderDraft): VariableFolder {
  const folder = finished.get(draft);
  assert(folder !== undefined, 'buildVariableTree: a folder is finished before its parent');
  return folder;
}

function pushChildren(pending: VariableTreeRow[], folder: VariableFolder, depth: number, isOpen: (path: string) => boolean): void {
  for (let index = folder.files.length - 1; index >= 0; index--) {
    const file = folder.files[index];
    assert(file !== undefined, 'variableTreeRows: a file at every index');
    pending.push({ kind: 'file', file, depth });
  }
  for (let index = folder.folders.length - 1; index >= 0; index--) {
    const child = folder.folders[index];
    assert(child !== undefined, 'variableTreeRows: a folder at every index');
    pending.push({ kind: 'folder', folder: child, depth, open: isOpen(child.path) });
  }
}

function sharedFolderSegments(files: readonly Pick<VariableFile, 'rel'>[]): readonly string[] {
  const first = files[0];
  if (first === undefined) {
    return [];
  }
  let shared = first.rel.split('/').slice(0, -1);
  for (const file of files) {
    const segments = file.rel.split('/');
    let length = 0;
    while (length < shared.length && length < segments.length - 1 && shared[length] === segments[length]) {
      length++;
    }
    if (length < shared.length) {
      shared = shared.slice(0, length);
    }
  }
  return shared;
}

function folderOf(rel: string): string {
  const slash = rel.lastIndexOf('/');
  return slash < 0 ? '' : rel.slice(0, slash);
}

const NAME_ORDER = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
function byName(left: VariableFolder, right: VariableFolder): number {
  return NAME_ORDER.compare(left.name, right.name);
}
