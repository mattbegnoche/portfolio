import type { FrontmatterInventory, Usage } from '../../../../shared/engine/frontmatterManager/managerTypes';
import { FRONTMATTER_MANAGER_LIMITS } from '../../../../shared/engine/frontmatterManager/managerLimits';
import { assert } from '../../../../shared/core/assert';
import type { Translator } from '../../../lib/i18n/localeContext';

export interface RowUsage {
  readonly count: number;
  readonly label: string;
}

export function usagesOf(inventory: FrontmatterInventory, names: readonly string[]): readonly Usage[] {
  const all = names.flatMap((name) => inventory.usages.get(name) ?? []);
  return all.sort((first, second) => first.span.from - second.span.from).slice(0, FRONTMATTER_MANAGER_LIMITS.usagesListedMax);
}

export function usageCount(inventory: FrontmatterInventory, names: readonly string[]): number {
  return names.reduce((total, name) => total + (inventory.usageCounts.get(name) ?? 0), 0);
}

export function rowUsage(
  inventory: FrontmatterInventory,
  names: readonly string[],
  options: { readonly translate: Translator; readonly instances: boolean },
): RowUsage {
  const { translate } = options;
  const count = usageCount(inventory, names);
  assert(Number.isSafeInteger(count), 'A usage count is a whole number');
  assert(count >= 0, 'A usage count is never negative');
  const label =
    count === 0
      ? translate('frontmatter.unused')
      : options.instances
        ? translate('frontmatter.usage.instances', { count })
        : translate('frontmatter.usage.times', { count });
  return { count, label };
}
