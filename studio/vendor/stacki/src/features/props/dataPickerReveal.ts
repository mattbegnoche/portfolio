
import { assert } from '../../../shared/core/assert';
import { IMPORTS_PART } from '../../editor/dataParts';
import { LIMITS } from '../../../shared/core/limits';
import { CHIP_KIND_LIMITS, parseChipPath } from '../../ui/chipKind/chipKind';

export interface RevealNode {
  readonly path: string;
  readonly section?: string | undefined;
  readonly part?: string | undefined;
  readonly children: readonly RevealNode[] | undefined;
}

export function revealPathOf(expression: string | undefined, tree: readonly RevealNode[]): string | undefined {
  const text = (expression ?? '').trim();
  if (text.length === 0) {
    return undefined;
  }
  if (text.length > CHIP_KIND_LIMITS.expressionCharsMax) {
    return undefined;
  }
  const parsed = parseChipPath(text);
  if (parsed === undefined) {
    return undefined;
  }
  assert(parsed.key.length > 0, 'revealPathOf: a parsed path has a key');
  const paths = treePaths(tree);
  if (paths.has(parsed.key)) {
    return parsed.key;
  }
  const prop = propPathOf(parsed.root, parsed.key);
  if (prop !== undefined) {
    if (paths.has(prop) || paths.has(prop.split(/[.[]/)[0] ?? '')) {
      return prop;
    }
  }
  const imported = tree.find((node) => node.part === IMPORTS_PART && node.path === parsed.root);
  if (imported !== undefined) {
    return imported.path;
  }
  return parsed.key;
}

function propPathOf(root: string, key: string): string | undefined {
  const prefix = 'Astro.props.';
  if (root !== 'Astro') {
    return undefined;
  }
  if (!key.startsWith(prefix)) {
    return undefined;
  }
  const rest = key.slice(prefix.length);
  return rest.length === 0 ? undefined : rest;
}

export function treePaths(tree: readonly RevealNode[]): ReadonlySet<string> {
  const paths = new Set<string>();
  const pending: RevealNode[] = [...tree];
  for (let visited = 0; pending.length > 0; visited++) {
    if (visited < LIMITS.treeNodesMax) {
      const node = pending.pop();
      assert(node !== undefined, 'treePaths: a queued node');
      paths.add(node.path);
      for (const child of node.children ?? []) {
        pending.push(child);
      }
    } else {
      break;
    }
  }
  assert(paths.size <= LIMITS.treeNodesMax, 'treePaths: node limit');
  return paths;
}
