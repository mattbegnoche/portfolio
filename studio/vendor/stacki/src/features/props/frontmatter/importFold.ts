import { assert } from '../../../../shared/core/assert';
import { sectionOf } from '../../../../shared/engine/frontmatterManager/importGroup';
import type { FrontmatterInventory, ManagedImport } from '../../../../shared/engine/frontmatterManager/managerTypes';
import { usageCount } from './rowUsage';

export function foldedImports(inventory: FrontmatterInventory): ReadonlyMap<string, readonly ManagedImport[]> {
  const folded = new Map<string, ManagedImport[]>();
  for (const entry of inventory.imports) {
    const owner = soleVariableOf(inventory, entry);
    if (owner !== undefined) {
      folded.set(owner, [...(folded.get(owner) ?? []), entry]);
    }
  }
  assert(
    [...folded.values()].every((entries) => entries.length > 0),
    'A variable listed holds at least one import',
  );
  return folded;
}

export function isFolded(folded: ReadonlyMap<string, readonly ManagedImport[]>, entry: ManagedImport): boolean {
  return [...folded.values()].some((entries) => entries.includes(entry));
}

function soleVariableOf(inventory: FrontmatterInventory, entry: ManagedImport): string | undefined {
  if (sectionOf(entry.group) !== 'files' || entry.typeOnly) {
    return undefined;
  }
  if (entry.group === 'package' || entry.group === 'astro') {
    return undefined;
  }
  const names = entry.bindings.map((binding) => binding.local);
  if (names.length === 0) {
    return undefined;
  }
  const uses = names.flatMap((name) => inventory.usages.get(name) ?? []);
  const count = usageCount(inventory, names);
  if (uses.length === 0 || uses.length < count) {
    return undefined;
  }
  const owners = new Set(
    uses.map((use) => {
      if (use.place !== 'frontmatter') {
        return undefined;
      }
      return inventory.variables.find((variable) => variable.statement.from <= use.span.from && use.span.to <= variable.statement.to)?.name;
    }),
  );
  if (owners.size !== 1) {
    return undefined;
  }
  const [owner] = owners;
  return owner;
}
