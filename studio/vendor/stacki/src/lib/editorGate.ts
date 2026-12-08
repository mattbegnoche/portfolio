import { assert } from '../../shared/core/assert';
import type { EditorPart } from '../../shared/properties/projectRoles';
import { currentRole } from './currentRole';

export function editingOffFor(part: EditorPart): string | undefined {
  const role = currentRole();
  assert(!role.isAdmin || role.editorOff.size === 0, 'Admin has every editing option');
  return role.editorOff.has(part) ? role.name : undefined;
}
