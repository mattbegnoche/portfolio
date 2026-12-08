import { readModuleScope } from '../jsScope';
import { allNodes } from './pageNodes';
import type { PageNode } from '../../page/pageNode';
import type { ImportBinding } from './managerTypes';
import { maskImportAttributes } from './importAttributes';

export interface PropMismatch {
  readonly unknown: readonly string[];
  readonly missing: readonly string[];
}

export function propsPassed(nodes: readonly PageNode[], name: string): readonly string[] {
  const passed = new Set<string>();
  for (const node of allNodes(nodes)) {
    if (node.kind === 'component' && node.name === name) {
      for (const prop of Object.keys(node.props ?? {})) {
        passed.add(prop);
      }
    }
  }
  return [...passed];
}

export function propMismatch(
  passed: readonly string[],
  target: { readonly fields: readonly { readonly name: string; readonly optional: boolean }[]; readonly takesRest: boolean },
): PropMismatch {
  const declared = new Set(target.fields.map((field) => field.name));
  const unknown = target.takesRest ? [] : passed.filter((prop) => !declared.has(prop) && !ASTRO_DIRECTIVE.test(prop) && prop !== 'slot');
  const given = new Set(passed);
  const missing = target.fields.filter((field) => !field.optional && !given.has(field.name)).map((field) => field.name);
  return { unknown, missing };
}

const ASTRO_DIRECTIVE = /^(client|set|is|transition|server|define):/;

export interface ModuleExports {
  readonly names: ReadonlySet<string>;
  readonly hasDefault: boolean;
}

export function readModuleExports(text: string, kind: 'script' | 'json'): ModuleExports | undefined {
  if (kind === 'json') {
    return jsonExports(text);
  }
  const analysis = readModuleScope(maskImportAttributes(text).text);
  if (!analysis.valid) {
    return undefined;
  }
  const hasDefault = /\bexport\s+default\b/.test(text) || /\bas\s+default\b/.test(text);
  return { names: analysis.exported, hasDefault };
}

function jsonExports(text: string): ModuleExports | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return undefined;
  }
  const names =
    typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? Object.keys(parsed).filter((key) => /^[A-Za-z_$][\w$]*$/.test(key)) : [];
  return { names: new Set(names), hasDefault: true };
}

export function missingExports(bindings: readonly ImportBinding[], exports: ModuleExports): readonly string[] {
  const missing: string[] = [];
  for (const binding of bindings) {
    if (binding.kind === 'default' && !exports.hasDefault) {
      missing.push('default');
    } else if (binding.kind === 'named' && !exports.names.has(binding.imported)) {
      missing.push(binding.imported);
    }
  }
  return missing;
}
