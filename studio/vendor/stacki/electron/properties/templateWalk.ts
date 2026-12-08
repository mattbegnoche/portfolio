import { assert } from '../../shared/core/assert';
import type { Result } from '../../shared/core/result';
import { parseTemplateTree, type TemplateNode, type TemplateTree } from '../parse/astroTemplateTree';

export type { TemplateAttribute, TemplateNode, TemplateTree } from '../parse/astroTemplateTree';

export function parseCountedTemplate(source: string): Result<TemplateTree> {
  const tree = parseTemplateTree(source);
  if (tree.ok) {
    assert(tree.value.nodeCount >= 1, 'parseCountedTemplate: the root is counted');
    assert(tree.value.root.type === 'root', 'parseCountedTemplate: the tree starts at its root');
  }
  return tree;
}

export function queueTemplateChildren<T>(pending: T[], children: readonly TemplateNode[], budget: number, entry: (child: TemplateNode) => T): void {
  assert(Number.isSafeInteger(budget), 'queueTemplateChildren: the budget is an integer');
  for (const child of children) {
    pending.push(entry(child));
  }
  assert(pending.length <= budget, 'queueTemplateChildren: a walk queues no more nodes than the template has');
}

function lastAtOrBefore(sorted: readonly number[], value: number): number {
  let low = 0;
  let high = sorted.length;
  const stepsMax = Math.ceil(Math.log2(sorted.length + 1)) + 1;
  for (let steps = 0; low < high; steps += 1) {
    assert(steps <= stepsMax, 'lastAtOrBefore: a binary search halves its range');
    const middle = low + Math.floor((high - low) / 2);
    const entry = sorted[middle];
    assert(entry !== undefined, 'lastAtOrBefore: the middle is in range');
    if (entry <= value) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }
  return low - 1;
}

let lastLines: { readonly source: string; readonly starts: readonly number[] } | undefined;

export function sourceLineAt(source: string, position: number): number {
  assert(position >= 0, 'A line is asked for inside the source');
  assert(position <= source.length, 'A line is asked for inside the source');
  if (lastLines?.source !== source) {
    const starts = [0];
    for (let index = source.indexOf('\n'); index >= 0; index = source.indexOf('\n', index + 1)) {
      starts.push(index + 1);
    }
    lastLines = { source, starts };
  }
  const line = lastAtOrBefore(lastLines.starts, position) + 1;
  assert(line >= 1, 'sourceLineAt: lines are 1-based');
  assert(line <= lastLines.starts.length, 'sourceLineAt: the line exists');
  return line;
}
