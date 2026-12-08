import { assert } from '../../core/assert';
import { bareSpec, isAssetFile, isComponentFile, sameFamily } from './importGroup';
import type { FrontmatterInventory, ManagerPlan } from './managerTypes';

const SPEC_CHARS_MAX = 1024;

export function planSwitchSource(inventory: FrontmatterInventory, order: number, spec: string): ManagerPlan {
  const entry = inventory.imports[order];
  if (entry === undefined) {
    return { ok: false, problem: { code: 'not-found' } };
  }
  assert(entry.order === order, 'An import is listed at its own order');
  if (spec === entry.spec) {
    return { ok: false, problem: { code: 'same-source' } };
  }
  if (spec === '' || spec.length > SPEC_CHARS_MAX || /["'\n\r\\]/.test(spec)) {
    return { ok: false, problem: { code: 'not-an-asset', path: spec } };
  }
  if (entry.group === 'asset' && !isAssetFile(spec)) {
    return { ok: false, problem: { code: 'not-an-asset', path: spec } };
  }
  if (entry.group === 'component' && !isComponentFile(bareSpec(spec))) {
    return { ok: false, problem: { code: 'not-an-asset', path: spec } };
  }
  if (entry.group !== 'package' && entry.group !== 'astro' && !sameFamily(entry.spec, bareSpec(spec))) {
    return { ok: false, problem: { code: 'not-an-asset', path: spec } };
  }
  return { ok: true, changes: [{ from: entry.specSpan.from, to: entry.specSpan.to, text: `${entry.quote}${spec}${entry.quote}` }] };
}
