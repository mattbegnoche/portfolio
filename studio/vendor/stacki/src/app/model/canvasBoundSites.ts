
import type { CanvasSourceNode } from '../../features/preview/canvasTextSource';
import { assert } from '../../../shared/core/assert';
import { LIMITS } from '../../../shared/core/limits';
import {
  BOUND_TEXT_LIMITS,
  boundLoopOf,
  expressionInLoops,
  parseBoundPath,
  resolveBoundList,
  resolveBoundText,
  type BoundListOutcome,
  type BoundTextBlock,
  type BoundTextEnvironment,
  type BoundTextLoop,
  type BoundTextSite,
} from '../../editor/boundText';

export const CANDIDATES_MAX = 200;
export const TARGETS_MAX = 400;

export type LoopHead = { readonly item: string; readonly list: string; readonly exact: boolean };

export interface Candidate {
  readonly node: CanvasSourceNode;
  readonly parent: CanvasSourceNode;
  readonly expression: string;
  readonly loops: readonly LoopHead[];
  readonly ordered: boolean;
}

export interface Resolved {
  readonly candidate: Candidate;
  readonly suffix: string;
  readonly path: string;
  readonly copy?: { readonly index: number; readonly of: number };
  readonly outcome: { readonly ok: true; readonly site: BoundTextSite } | { readonly ok: false; readonly block: BoundTextBlock };
}

const NO_LOOPS: Candidate['loops'] = [];

export function candidatesOf(source: string, nodes: readonly CanvasSourceNode[]): Candidate[] {
  const found: Candidate[] = [];
  const stack: {
    readonly node: CanvasSourceNode;
    readonly parent: CanvasSourceNode | undefined;
    readonly loops: Candidate['loops'] | undefined;
    readonly ordered: boolean;
  }[] = nodes.map((node) => ({ node, parent: undefined, loops: NO_LOOPS, ordered: true })).reverse();
  for (let visited = 0; stack.length > 0 && visited < 20_000; visited++) {
    const entry = stack.pop();
    assert(entry !== undefined, 'The candidate walk has an entry');
    const { node, parent, loops, ordered } = entry;
    const own = node.kind === 'map' ? boundLoopOf(node.head ?? '') : undefined;
    const inside = loops === undefined || (node.kind === 'map' && own === undefined) ? undefined : own === undefined ? loops : [...loops, own];
    if (node.kind === 'expr' && loops !== undefined && parent !== undefined && (parent.kind === 'element' || parent.kind === 'component')) {
      const expression = node.start === undefined || node.end === undefined ? '' : source.slice(node.start + 1, node.end - 1).trim();
      if (parseBoundPath(expression) !== undefined) {
        found.push({ node, parent, expression, loops, ordered: ordered && (loops?.every((loop) => loop.exact) ?? false) });
      }
    }
    for (const child of [...(node.children ?? [])].reverse()) {
      stack.push({ node: child, parent: node, loops: inside, ordered: ordered && !leavesCopiesOut(node, loops) });
    }
  }
  return found;
}

export function leavesCopiesOut(node: { readonly kind: string }, loops: readonly unknown[] | undefined): boolean {
  return loops !== undefined && loops.length > 0 && ['cond', 'branch', 'expr'].includes(node.kind);
}

export async function resolveCandidate(environment: BoundTextEnvironment, candidate: Candidate, budget: number): Promise<Resolved[]> {
  const parsed = parseBoundPath(candidate.expression);
  const usesLoop = parsed !== undefined && candidate.loops.some((loop) => loop.item === parsed.root);
  if (candidate.loops.length > 0 && !usesLoop) {
    return [refused(candidate, { reason: 'duplicate', file: '', detail: 'Every pass of the loop prints the same words.' })];
  }
  const combinations: BoundTextLoop[][] = [];
  const failures: { readonly block: BoundTextBlock | undefined }[] = [];
  const count = (list: string) => resolveBoundList(environment, list);
  await enumerate(count, candidate.loops, [], combinations, Math.min(budget, BOUND_TEXT_LIMITS.itemsMax), failures);
  const results: Resolved[] = [];
  const copies = candidate.ordered && failures.length === 0 && combinations.length > 0 && combinations.length < budget ? combinations.length : undefined;
  for (const [position, combination] of combinations.entries()) {
    const path = expressionInLoops(candidate.expression, combination);
    const suffix = combination.map((loop) => `~${loop.index}`).join('');
    const copy = copies === undefined ? undefined : { index: position, of: copies };
    results.push({ candidate, suffix, path, ...(copy === undefined ? {} : { copy }), outcome: await resolveBoundText(environment, path) });
  }
  if (copies !== undefined) {
    return sharedValues(results);
  }
  const editable = results.filter((entry) => entry.outcome.ok);
  const first = results.find((entry) => !entry.outcome.ok)?.outcome;
  const block = first !== undefined && !first.ok ? first.block : failures[0]?.block;
  return [...editable, ...(block === undefined || (editable.length > 0 && results.length === editable.length) ? [] : [refused(candidate, block)])];
}

function sharedValues(results: readonly Resolved[]): Resolved[] {
  const uses = new Map<string, number>();
  for (const entry of results) {
    if (entry.outcome.ok) {
      const key = `${entry.outcome.site.file}\u0000${entry.outcome.site.start}`;
      uses.set(key, (uses.get(key) ?? 0) + 1);
    }
  }
  return results.map((entry) => {
    if (!entry.outcome.ok || (uses.get(`${entry.outcome.site.file}\u0000${entry.outcome.site.start}`) ?? 0) < 2) {
      return entry;
    }
    const block: BoundTextBlock = { reason: 'shared', file: entry.outcome.site.file, detail: 'Other items print this same value.' };
    return { ...entry, outcome: { ok: false as const, block } };
  });
}

export function refused(candidate: Candidate, block: BoundTextBlock): Resolved {
  return { candidate, suffix: '', path: candidate.expression, outcome: { ok: false, block } };
}

export type ListCounter = (list: string) => Promise<BoundListOutcome>;

export async function loopCombinations(
  count: ListCounter,
  loops: readonly LoopHead[],
  budget: number,
): Promise<{ readonly combinations: readonly (readonly BoundTextLoop[])[]; readonly failure: BoundTextBlock | undefined }> {
  assert(budget >= 0, 'A budget is never negative');
  const combinations: BoundTextLoop[][] = [];
  const failures: { readonly block: BoundTextBlock | undefined }[] = [];
  await enumerate(count, loops, [], combinations, Math.min(budget, BOUND_TEXT_LIMITS.itemsMax), failures);
  assert(combinations.length <= BOUND_TEXT_LIMITS.itemsMax, 'Loop combinations stay within the item bound');
  return { combinations, failure: failures[0]?.block };
}

async function enumerate(
  count: ListCounter,
  loops: Candidate['loops'],
  chosen: readonly BoundTextLoop[],
  into: BoundTextLoop[][],
  budget: number,
  failure: { readonly block: BoundTextBlock | undefined }[],
): Promise<void> {
  const depth = chosen.length;
  assert(depth <= LIMITS.treeDepthMax, 'Loops nest within the tree depth bound');
  const loop = loops[depth];
  if (loop === undefined) {
    into.push([...chosen]);
    return;
  }
  const counted = await count(expressionInLoops(loop.list, chosen));
  if (!counted.ok) {
    failure.push({ block: counted.block });
    return;
  }
  for (let index = 0; index < counted.count && into.length < budget; index++) {
    await enumerate(count, loops, [...chosen, { item: loop.item, list: loop.list, index }], into, budget, failure);
  }
}

export interface LoopedNode<Node> {
  readonly node: Node;
  readonly loops: readonly LoopHead[] | undefined;
}

export function nodesWithLoops<Node extends { readonly kind: string; readonly head?: string | undefined; readonly children?: readonly Node[] | undefined }>(
  nodes: readonly Node[],
): LoopedNode<Node>[] {
  const found: LoopedNode<Node>[] = [];
  const stack: LoopedNode<Node>[] = nodes.map((node) => ({ node, loops: NO_LOOPS })).reverse();
  for (let visited = 0; stack.length > 0 && visited < 20_000; visited++) {
    const entry = stack.pop();
    assert(entry !== undefined, 'The loop walk has an entry');
    found.push(entry);
    const own = entry.node.kind === 'map' ? boundLoopOf(entry.node.head ?? '') : undefined;
    const inside =
      entry.loops === undefined || (entry.node.kind === 'map' && own === undefined) ? undefined : own === undefined ? entry.loops : [...entry.loops, own];
    for (const child of [...(entry.node.children ?? [])].reverse()) {
      stack.push({ node: child, loops: inside });
    }
  }
  return found;
}

export async function resolvePageTexts(
  environment: BoundTextEnvironment,
  nodes: readonly CanvasSourceNode[],
  skip: (candidate: Candidate) => boolean = () => false,
): Promise<Resolved[]> {
  const resolved: Resolved[] = [];
  for (const candidate of candidatesOf(environment.page.text, nodes).slice(0, CANDIDATES_MAX)) {
    if (skip(candidate)) {
      continue;
    }
    resolved.push(...(await resolveCandidate(environment, candidate, TARGETS_MAX - resolved.length)));
    if (resolved.length >= TARGETS_MAX) {
      break;
    }
  }
  return resolved;
}
