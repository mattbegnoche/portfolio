
import { assert } from '../../../shared/core/assert';
import type { DataContext } from '../../editor/dataScope';
import type { TreeNode } from '../../editor/dataSample';
import type { ImportLike } from '../../editor/dataSource';
import { dataTree } from '../../editor/dataSuggest';
import { kindOfImport } from '../../ui/chipKind/chipScope';
import { IMPORTS_PART } from '../../editor/dataParts';
import { isSourceSection } from './dataPickerModel';

export const IMPORT_ROWS_MAX = 200;

export function pickerTree(context: DataContext | undefined): TreeNode[] {
  const tree = dataTree(context);
  return withImportRoots(tree, context?.imports ?? []);
}

export function withImportRoots(tree: readonly TreeNode[], imports: readonly ImportLike[]): TreeNode[] {
  const taken = new Set(tree.map((node) => node.path));
  const rows: TreeNode[] = [];
  for (const imp of imports.slice(0, IMPORT_ROWS_MAX)) {
    const row = importRow(imp, taken);
    if (row !== undefined) {
      taken.add(row.path);
      rows.push(row);
    }
  }
  assert(rows.length <= IMPORT_ROWS_MAX, 'withImportRoots: import rows are bounded');
  const at = tree.findIndex((node) => isSourceSection(node.section));
  const cut = at < 0 ? tree.length : at;
  const out = [...tree.slice(0, cut), ...rows, ...tree.slice(cut)];
  assert(out.length === tree.length + rows.length, 'withImportRoots: every root is kept');
  return out;
}

function importRow(imp: ImportLike, taken: ReadonlySet<string>): TreeNode | undefined {
  const name = imp.name ?? '';
  if (name === '') {
    return undefined;
  }
  if (taken.has(name)) {
    return undefined;
  }
  const value = kindOfImport(imp);
  if (value === undefined) {
    return undefined;
  }
  if (value.kind !== 'image') {
    return undefined;
  }
  const importSpec = value.source === undefined || value.source === '' ? {} : { importSpec: value.source };
  return { path: name, key: name, kind: 'image', preview: value.detail ?? '', children: undefined, section: 'frontmatter', part: IMPORTS_PART, ...importSpec };
}
