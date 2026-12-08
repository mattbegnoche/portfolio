import { assert } from '../../core/assert';

export interface KeptRow {
  readonly index: number;
  readonly id: string;
}

export interface ArrayIds {
  readonly kept: readonly KeptRow[];
  readonly skipped: readonly number[];
  readonly replaced: readonly number[];
}

export function astroArrayIds(rows: readonly unknown[]): ArrayIds {
  const lastAt = new Map<string, number>();
  const ids: (string | undefined)[] = rows.map((row) => astroRowId(row));
  ids.forEach((id, index) => {
    if (id !== undefined) {
      lastAt.set(id, index);
    }
  });
  const kept: KeptRow[] = [];
  const skipped: number[] = [];
  const replaced: number[] = [];
  ids.forEach((id, index) => {
    if (id === undefined) {
      skipped.push(index);
    } else if (lastAt.get(id) === index) {
      kept.push({ index, id });
    } else {
      replaced.push(index);
    }
  });
  assert(kept.length + skipped.length + replaced.length === rows.length, 'Every row is kept, skipped or replaced');
  assert(new Set(kept.map((row) => row.id)).size === kept.length, 'Kept rows have distinct ids');
  return { kept, skipped, replaced };
}

export function astroRowId(row: unknown): string | undefined {
  if (typeof row !== 'object' || row === null) {
    return undefined;
  }
  const fields: Readonly<Record<string, unknown>> = Object.fromEntries(Object.entries(row));
  const raw = fields['id'] ?? fields['slug'];
  if (raw === undefined || raw === null) {
    return undefined;
  }
  const id = String(raw);
  return id.length === 0 ? undefined : id;
}
