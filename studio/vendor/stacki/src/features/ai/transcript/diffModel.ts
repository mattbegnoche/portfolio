import { assert } from '../../../../shared/core/assert';
import { diffRows, type DiffRow } from '../../../lib/lineDiff';

export const DIFF_VIEW_LIMITS = {
  contextLines: 3,
  gapInlineMax: 2,
  revealStep: 40,
  rowsCompactMax: 400,
  rowsPageMax: 4_000,
} as const satisfies Record<string, number>;

export type FileDiff =
  | { readonly kind: 'binary' }
  | { readonly kind: 'same'; readonly lineEndingsChanged: boolean }
  | {
      readonly kind: 'text';
      readonly rows: readonly DiffRow[];
      readonly added: number;
      readonly removed: number;
      readonly exact: boolean;
      readonly oldText: string;
      readonly newText: string;
    };

export interface ChangeCounts {
  readonly added: number;
  readonly removed: number;
}

export type DiffBlock =
  | { readonly kind: 'row'; readonly index: number; readonly row: DiffRow }
  | { readonly kind: 'gap'; readonly key: number; readonly hidden: number; readonly step: number };

export interface VisibleDiff {
  readonly blocks: readonly DiffBlock[];
  readonly cut: number;
  readonly total: number;
}

export function normalizeDiffText(text: string): string {
  const unified = text.replace(/\r\n?/g, '\n');
  return unified.endsWith('\n') ? unified.slice(0, -1) : unified;
}

export function buildFileDiff(oldText: string | undefined, newText: string | undefined): FileDiff {
  if ((oldText?.includes('\u0000') ?? false) || (newText?.includes('\u0000') ?? false)) {
    return { kind: 'binary' };
  }
  const oldNormal = normalizeDiffText(oldText ?? '');
  const newNormal = normalizeDiffText(newText ?? '');
  if (oldNormal === newNormal) {
    return { kind: 'same', lineEndingsChanged: (oldText ?? '') !== (newText ?? '') };
  }
  const result = diffRows(oldNormal, newNormal);
  const rows = deletionsFirst(result.rows);
  const counts = countRows(rows);
  assert(counts.added + counts.removed > 0, 'buildFileDiff: different texts have at least one changed row');
  return { kind: 'text', rows, added: counts.added, removed: counts.removed, exact: result.exact, oldText: oldNormal, newText: newNormal };
}

export function countRows(rows: readonly DiffRow[]): ChangeCounts {
  let added = 0;
  let removed = 0;
  for (const row of rows) {
    if (row.kind === 'added') {
      added += 1;
    } else if (row.kind === 'deleted') {
      removed += 1;
    }
  }
  return { added, removed };
}

export function countsOf(diff: FileDiff): ChangeCounts | undefined {
  return diff.kind === 'text' ? { added: diff.added, removed: diff.removed } : undefined;
}

function deletionsFirst(rows: readonly DiffRow[]): readonly DiffRow[] {
  const out: DiffRow[] = [];
  let deleted: DiffRow[] = [];
  let added: DiffRow[] = [];
  const flush = (): void => {
    out.push(...deleted, ...added);
    deleted = [];
    added = [];
  };
  for (const row of rows) {
    if (row.kind === 'context') {
      flush();
      out.push(row);
    } else if (row.kind === 'deleted') {
      deleted.push(row);
    } else {
      added.push(row);
    }
  }
  flush();
  assert(out.length === rows.length, 'deletionsFirst: no row is lost or repeated');
  return out;
}

export function visibleBlocks(
  rows: readonly DiffRow[],
  options: { readonly context: number; readonly revealed: ReadonlyMap<number, number>; readonly rowsMax: number },
): VisibleDiff {
  assert(options.context >= 0, 'visibleBlocks: context is a count');
  assert(options.rowsMax > 0, 'visibleBlocks: the row cap is positive');
  const near = new Uint8Array(rows.length);
  rows.forEach((row, index) => {
    if (row.kind === 'context') {
      return;
    }
    const first = Math.max(0, index - options.context);
    const last = Math.min(rows.length - 1, index + options.context);
    for (let at = first; at <= last; at++) {
      near[at] = 1;
    }
  });
  const blocks: DiffBlock[] = [];
  let index = 0;
  while (index < rows.length) {
    const row = rows[index];
    if (row === undefined) {
      break;
    }
    if (near[index] === 1) {
      blocks.push({ kind: 'row', index, row });
      index += 1;
    } else {
      const start = index;
      while (index < rows.length && near[index] === 0) {
        index += 1;
      }
      if (index - start <= DIFF_VIEW_LIMITS.gapInlineMax) {
        pushRows(blocks, rows, start, index);
      } else {
        pushGap(blocks, rows, { start, end: index }, options.revealed.get(start) ?? 0);
      }
    }
  }
  const total = blocks.length;
  return { blocks: blocks.slice(0, options.rowsMax), cut: Math.max(0, total - options.rowsMax), total };
}

function pushRows(blocks: DiffBlock[], rows: readonly DiffRow[], from: number, to: number): void {
  for (let at = from; at < to; at++) {
    const row = rows[at];
    if (row !== undefined) {
      blocks.push({ kind: 'row', index: at, row });
    }
  }
}

function pushGap(blocks: DiffBlock[], rows: readonly DiffRow[], run: { readonly start: number; readonly end: number }, requested: number): void {
  const length = run.end - run.start;
  const shown = Math.min(requested, length);
  const hidden = length - shown;
  const leading = run.start === 0;
  const gap: DiffBlock = { kind: 'gap', key: run.start, hidden, step: Math.min(hidden, DIFF_VIEW_LIMITS.revealStep) };
  if (hidden > 0 && leading) {
    blocks.push(gap);
    pushRows(blocks, rows, run.end - shown, run.end);
  } else if (hidden > 0) {
    pushRows(blocks, rows, run.start, run.start + shown);
    blocks.push(gap);
  } else {
    pushRows(blocks, rows, run.start, run.end);
  }
}


export function countsLabel(counts: ChangeCounts): string {
  return `+${counts.added} −${counts.removed}`;
}
