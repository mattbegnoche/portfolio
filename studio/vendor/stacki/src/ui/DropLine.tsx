import { assert } from '../../shared/core/assert';

export function DropLine() {
  return <div className="drop-indicator" aria-hidden="true" />;
}

export type DropEdge = 'before' | 'after';

export function DropGap({ edge }: { readonly edge: DropEdge }) {
  return (
    <span className={`drop-gap is-${edge}`} aria-hidden="true">
      <DropLine />
    </span>
  );
}

export function dropEdgeOf(index: number, gap: number | undefined, count: number): DropEdge | undefined {
  assert(Number.isSafeInteger(index), 'dropEdgeOf: the row index is an integer');
  assert(index >= 0, 'dropEdgeOf: the row is one of the list');
  assert(index < count, 'dropEdgeOf: the row is one of the list');
  if (gap === undefined) {
    return undefined;
  }
  assert(gap >= 0, 'dropEdgeOf: the gap is inside the list');
  assert(gap <= count, 'dropEdgeOf: the gap is inside the list');
  if (gap === index) {
    return 'before';
  }
  if (gap === count) {
    return index === count - 1 ? 'after' : undefined;
  }
  return undefined;
}
