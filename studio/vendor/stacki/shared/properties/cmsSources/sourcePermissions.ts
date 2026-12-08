import { assert } from '../../core/assert';
import { can, type RoleView, type StaticAccessFeature } from '../projectRoles';

export const SOURCE_CHANGE_FEATURE = 'settings:cms' satisfies StaticAccessFeature;
export const SOURCE_USE_FEATURE = 'panel:cms' satisfies StaticAccessFeature;

export function canChangeSources(role: RoleView): boolean {
  assert(role.id.length > 0, 'A source permission is asked of a resolved role');
  if (can(role, SOURCE_CHANGE_FEATURE)) {
    return can(role, SOURCE_USE_FEATURE);
  }
  return false;
}

export function canUseSources(role: RoleView): boolean {
  return can(role, SOURCE_USE_FEATURE);
}
