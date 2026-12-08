import { assert } from '../../core/assert';
import { bindingRenameChanges, type FileCode } from '../variableRename';
import { newNameProblem, takenNames } from './bindingNames';
import { maskedFile } from './readInventory';
import type { FrontmatterInventory, ManagerPlan } from './managerTypes';

export function planRenameBinding(file: FileCode, inventory: FrontmatterInventory, rename: { readonly from: string; readonly to: string }): ManagerPlan {
  assert(rename.from !== '', 'A rename names what it renames');
  if (rename.from === rename.to) {
    return { ok: false, problem: { code: 'no-change' } };
  }
  if (!inventory.valid) {
    return { ok: false, problem: { code: 'frontmatter-invalid' } };
  }
  const drawn = inventory.usages.get(rename.from)?.some((usage) => usage.form === 'tag') === true || inventory.codeTags.has(rename.from);
  const problem = newNameProblem(rename.to, { taken: takenNames(inventory), tag: drawn });
  if (problem !== undefined) {
    return { ok: false, problem };
  }
  const planned = bindingRenameChanges(maskedFile(file), rename);
  if (!planned.ok) {
    return { ok: false, problem: { code: 'rename-refused', problem: planned.problem } };
  }
  return { ok: true, changes: planned.changes };
}
