import { assert } from '../../../../../shared/core/assert';
import type { RemoteDocument, RemoteResult } from '../../../../../shared/properties/cmsRemote';
import type { RemoteValue } from '../../../../../shared/properties/cmsRemoteSchema';
import { TABLE_LIMITS } from '../tableLimits';

export interface RemoteChange {
  readonly id: string;
  readonly field: string;
  readonly value: RemoteValue | undefined;
}

export interface RunOutcome {
  readonly saved: number;
  readonly failed: number;
  readonly reason: string | undefined;
}

const FAILURES_CONSECUTIVE_MAX = 3;

export async function runWrites(
  changes: readonly RemoteChange[],
  write: (change: RemoteChange) => Promise<RemoteResult<RemoteDocument>>,
  onWritten: (change: RemoteChange, result: RemoteResult<RemoteDocument>) => void,
): Promise<RunOutcome> {
  assert(changes.length <= TABLE_LIMITS.writesQueuedMax, 'runWrites: a run is bounded');
  let saved = 0;
  let failed = 0;
  let failuresConsecutive = 0;
  let reason: string | undefined;
  for (const [index, change] of changes.entries()) {
    if (failuresConsecutive >= FAILURES_CONSECUTIVE_MAX) {
      failed += changes.length - index;
      for (const skipped of changes.slice(index)) {
        onWritten(skipped, { ok: false, message: reason ?? '' });
      }
      break;
    }
    const result = await write(change).catch((error: unknown): RemoteResult<RemoteDocument> => ({ ok: false, message: String(error) }));
    onWritten(change, result);
    if (result.ok) {
      saved += 1;
      failuresConsecutive = 0;
    } else {
      failed += 1;
      failuresConsecutive += 1;
      reason ??= result.message;
    }
  }
  assert(saved + failed === changes.length, 'runWrites: every change is saved or counted as failed');
  return { saved, failed, reason };
}

export function createWriteChain(): (run: () => Promise<void>) => Promise<void> {
  let tail: Promise<void> = Promise.resolve();
  return (run) => {
    const next = tail.then(run, run);
    tail = next.catch(() => undefined);
    return next;
  };
}
