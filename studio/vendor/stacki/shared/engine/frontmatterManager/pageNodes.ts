import { assert } from '../../core/assert';
import { LIMITS } from '../../core/limits';
import type { PageNode } from '../../page/pageNode';
import type { Span } from './managerTypes';

export function childrenOf(node: PageNode): readonly PageNode[] {
  switch (node.kind) {
    case 'element':
    case 'component':
      return node.children ?? [];
    case 'branch':
    case 'map':
    case 'function':
    case 'cond':
    case 'chunk-group':
      return node.children;
    case 'text':
    case 'raw':
    case 'expr':
    case 'raw-line':
    case 'comment':
      return [];
    default: {
      const exhaustive: never = node;
      return exhaustive;
    }
  }
}

export function allNodes(nodes: readonly PageNode[]): readonly PageNode[] {
  const pending = [...nodes];
  for (let at = 0; at < pending.length; at++) {
    assert(at < LIMITS.treeNodesMax, 'A page tree stays inside its node bound');
    const node = pending[at];
    assert(node !== undefined, 'A pending node is there');
    pending.push(...childrenOf(node));
  }
  return pending;
}

export function rangeOf(node: PageNode): Span | undefined {
  return node.start === undefined || node.end === undefined ? undefined : { from: node.start, to: node.end };
}
