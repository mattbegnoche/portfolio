import { assert } from '../../../shared/core/assert';

export const COMMIT_REMINDER_INTERVAL_MS = 60 * 60_000;

export const COMMIT_REMINDER_LINES = 200;

export interface CommitReminderChanges {
  readonly changedFiles: number;
  readonly changedLines: number | undefined;
  readonly oldestChangeAgeMs: number | undefined;
}

export type CommitReminderDot =
  | { readonly kind: 'none' }
  | { readonly kind: 'grey'; readonly label: 'git.reminder.dot.pending'; readonly hint: 'git.reminder.hint.pending' }
  | { readonly kind: 'colour'; readonly reason: 'lines' | 'time'; readonly label: 'git.reminder.dot.due'; readonly hint: 'git.reminder.hint.due' };

export const NO_COMMIT_REMINDER_DOT: CommitReminderDot = { kind: 'none' };

export function commitReminderDot(changes: CommitReminderChanges): CommitReminderDot {
  const { changedFiles, changedLines, oldestChangeAgeMs } = changes;
  assert(Number.isSafeInteger(changedFiles), 'Commit reminder dot: changed files are a whole number');
  assert(changedFiles >= 0, 'Commit reminder dot: changed files are not negative');
  if (changedLines !== undefined) {
    assert(Number.isSafeInteger(changedLines), 'Commit reminder dot: changed lines are a whole number');
    assert(changedLines >= 0, 'Commit reminder dot: changed lines are not negative');
  }
  if (changedFiles === 0) {
    return NO_COMMIT_REMINDER_DOT;
  }
  assert(oldestChangeAgeMs !== undefined, 'Commit reminder dot: uncommitted work has an age');
  assert(oldestChangeAgeMs >= 0, 'Commit reminder dot: the oldest change is not in the future');
  if (changedLines !== undefined && changedLines >= COMMIT_REMINDER_LINES) {
    return { kind: 'colour', reason: 'lines', label: 'git.reminder.dot.due', hint: 'git.reminder.hint.due' };
  }
  if (oldestChangeAgeMs >= COMMIT_REMINDER_INTERVAL_MS) {
    return { kind: 'colour', reason: 'time', label: 'git.reminder.dot.due', hint: 'git.reminder.hint.due' };
  }
  return { kind: 'grey', label: 'git.reminder.dot.pending', hint: 'git.reminder.hint.pending' };
}
