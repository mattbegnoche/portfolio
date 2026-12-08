import { assert } from '../../../../shared/core/assert';
import type { ManagedImport, ManagedVariable } from '../../../../shared/engine/frontmatterManager/managerTypes';
import { FRONTMATTER_MANAGER_LIMITS } from '../../../../shared/engine/frontmatterManager/managerLimits';

export interface ImportedCall {
  readonly spec: string;
  readonly local: string;
  readonly imported: string;
}

export function codeExpressionOf(variable: ManagedVariable, source: string): string | undefined {
  assert(variable.value.kind === 'code', 'codeExpressionOf: the variable is code');
  if (variable.valueSpan === undefined) {
    return undefined;
  }
  assert(variable.valueSpan.from <= variable.valueSpan.to, 'codeExpressionOf: the value span runs forward');
  assert(variable.valueSpan.to <= source.length, 'codeExpressionOf: the value span is inside the page');
  return source.slice(variable.valueSpan.from, variable.valueSpan.to);
}

export function importedCallOf(expression: string | undefined, imports: readonly ManagedImport[]): ImportedCall | undefined {
  assert(imports.length <= FRONTMATTER_MANAGER_LIMITS.importsMax, 'importedCallOf: the imports are bounded');
  if (expression === undefined || expression.length > FRONTMATTER_MANAGER_LIMITS.frontmatterCharsMax) {
    return undefined;
  }
  for (const entry of imports) {
    if (entry.typeOnly || entry.group === 'package' || entry.group === 'astro') {
      continue;
    }
    for (const binding of entry.bindings) {
      if (!binding.typeOnly && callsName(expression, binding.local)) {
        return { spec: entry.spec, local: binding.local, imported: binding.imported };
      }
    }
  }
  return undefined;
}

function callsName(expression: string, name: string): boolean {
  assert(/^[\w$]+$/.test(name), 'callsName: an import binds a plain name');
  const escaped = name.replace(/\$/g, '\\$');
  return new RegExp(`(^|[^\\w$.])${escaped}\\s*(?:\\??\\.\\s*[\\w$]+\\s*)*\\??\\.?\\(`).test(expression);
}
