import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { assert } from '../../../shared/core/assert';
import type { Formatters } from '../../../shared/core/i18n/format';
import type { IpcResults } from '../../../shared/ipc/ipcResults';
import { withReferencedMessage } from '../../../shared/core/i18n/referencedMessage';
import { useTranslate } from '../../lib/i18n/useTranslate';
import type { Translator } from '../../lib/i18n/localeContext';
import { cleanErrorKeepingReference, type Failure } from '../../lib/cleanError';
import { translateErrorText } from '../../lib/i18n/translateErrorText';
import { forgetProjectPreference, loadProjectPreference, saveProjectPreference, type ProjectPreferenceSpec } from '../../lib/projectPreference';
import { parseCommitHash } from '../../../shared/ipc/commitAvatars';
import { windowHeld } from '../../ui/busyLock';
import { COMMIT_TYPE_PROJECTS_MAX, commitTypeProjectKey } from './commitTypePreference';
import { pullGitBranch } from './gitChipBridge';
import {
  COMMIT_REMINDER_INTERVAL_MS,
  COMMIT_REMINDER_LINES,
  NO_COMMIT_REMINDER_DOT,
  commitReminderDot,
  type CommitReminderChanges,
  type CommitReminderDot,
} from './commitReminderDot';
import type { Conflict } from './gitConflictModel';

export type ToastKind = 'error' | 'success' | 'info';
export type ShowToast = (message: string, kind: ToastKind) => void;
type ActionWork = () => Promise<void>;
export type RunAction = (work: ActionWork, successMessage: string | undefined, label?: string) => Promise<boolean>;
export type PendingConflict = Conflict & { readonly deleteAfter: boolean };

export interface GitProject {
  readonly path: string;
  readonly name: string;
}

export interface GitHost {
  readonly info: IpcResults['git:info'] | undefined;
  readonly refresh: () => Promise<unknown>;
  readonly busy: string | undefined;
  readonly project: GitProject;
  readonly showToast: ShowToast;
  readonly flushSave: () => Promise<unknown>;
  readonly onWorktreeChanged?: (() => Promise<unknown>) | undefined;
  readonly onPulled?: (() => void) | undefined;
  readonly pullAccess?: 'allowed' | 'blocked';
  readonly reminder: CommitReminder;
}

export interface PullProgress {
  readonly commits: number | undefined;
}

export interface GitSession {
  readonly host: GitHost;
  readonly busy: string | undefined;
  readonly pulling: PullProgress | undefined;
  readonly error: string | undefined;
  readonly setError: React.Dispatch<React.SetStateAction<string | undefined>>;
  readonly runAction: RunAction;
  readonly conflict: PendingConflict | undefined;
  readonly setConflict: React.Dispatch<React.SetStateAction<PendingConflict | undefined>>;
  readonly pull: (commits: number | undefined) => void;
}

export function useGitSession(host: GitHost): GitSession {
  const translate = useTranslate();
  const [pulling, setPulling] = useState<PullProgress | undefined>(undefined);
  const [conflict, setConflict] = useState<PendingConflict | undefined>(undefined);
  const settled = useCallback(() => setPulling(undefined), []);
  const action = useActionRunner(host, translate, settled);
  const busy = action.busy ?? host.busy;
  const pull = (commits: number | undefined): void => {
    const info = host.info;
    if (!info?.isRepo || !info.head || info.branch === 'HEAD') {
      return;
    }
    if (host.pullAccess === 'blocked' || windowHeld() || conflict !== undefined) {
      return;
    }
    void action.runAction(
      async () => {
        setPulling({ commits });
        await pullBranch({ host, branch: info.branch, translate }, setConflict);
      },
      undefined,
      translate('git.busy.pulling'),
    );
  };
  return {
    host,
    busy,
    pulling,
    error: action.error,
    setError: action.setError,
    runAction: action.runAction,
    conflict,
    setConflict,
    pull,
  };
}

async function pullBranch(
  { host, branch, translate }: { readonly host: GitHost; readonly branch: string; readonly translate: Translator },
  onConflict: (conflict: PendingConflict) => void,
): Promise<void> {
  const result = await gitValue(pullGitBranch(host.project.path, branch));
  if ('conflicted' in result) {
    onConflict({ ...result, deleteAfter: false });
  } else if ('dirty' in result) {
    host.showToast(translate('git.pull.dirty'), 'error');
  } else {
    host.onPulled?.();
    host.showToast(translate(result.changed ? 'git.pull.done' : 'git.pull.upToDate'), 'success');
  }
}

export async function gitValue<Value>(pending: Promise<{ readonly ok: true; readonly value: Value } | Failure>): Promise<Value> {
  const result = await pending;
  if (!result.ok) {
    throw new Error(withReferencedMessage(result.error, result.errorRef));
  }
  return result.value;
}

function useActionRunner({ flushSave, refresh, onWorktreeChanged, showToast, busy: externalBusy }: GitHost, translate: Translator, settled: () => void) {
  const [busy, setBusy] = useState<string | undefined>(undefined);
  const [error, setError] = useState<string | undefined>(undefined);
  const pending = useRef(false);
  const runAction = useCallback<RunAction>(
    async (work, successMessage, label = translate('git.busy.working')) => {
      if (pending.current || externalBusy) {
        return false;
      }
      pending.current = true;
      setBusy(label);
      setError(undefined);
      try {
        await flushSave();
        await work();
        await refresh();
        await onWorktreeChanged?.();
        if (successMessage) {
          showToast(successMessage, 'success');
        }
        return true;
      } catch (caught: unknown) {
        const message = translateErrorText(cleanErrorKeepingReference(caught), translate);
        setError(message);
        showToast(message, 'error');
        return false;
      } finally {
        pending.current = false;
        setBusy(undefined);
        settled();
      }
    },
    [externalBusy, flushSave, onWorktreeChanged, refresh, settled, showToast, translate],
  );
  return { busy, error, setError, runAction } as const;
}


export { COMMIT_REMINDER_INTERVAL_MS, COMMIT_REMINDER_LINES } from './commitReminderDot';
export type { CommitReminderDot } from './commitReminderDot';

export type CommitReminderClock = { readonly kind: 'clean' } | { readonly kind: 'dirty'; readonly sinceMs: number; readonly head: string | undefined };

export type CommitReminderRead = { readonly kind: 'clean' } | { readonly kind: 'dirty'; readonly head: string | undefined };

export interface CommitReminderStart {
  readonly sinceMs: number;
  readonly head: string;
}

export type CommitReminderState =
  | { readonly kind: 'quiet'; readonly dueAtMs: number | undefined }
  | { readonly kind: 'time'; readonly sinceMs: number }
  | { readonly kind: 'lines'; readonly lines: number };

export const CLEAN_CLOCK: CommitReminderClock = { kind: 'clean' };

export function nextCommitReminderClock(
  clock: CommitReminderClock,
  read: CommitReminderRead,
  nowMs: number,
  kept: CommitReminderStart | undefined,
): CommitReminderClock {
  assert(Number.isFinite(nowMs), 'Commit reminder: the time is a number');
  if (read.kind === 'clean') {
    return CLEAN_CLOCK;
  }
  if (clock.kind === 'dirty' && clock.head === read.head) {
    return clock;
  }
  if (kept !== undefined && kept.head === read.head) {
    if (kept.sinceMs <= nowMs) {
      return { kind: 'dirty', sinceMs: kept.sinceMs, head: read.head };
    }
  }
  return { kind: 'dirty', sinceMs: nowMs, head: read.head };
}

export function parseCommitReminderStart(raw: unknown): CommitReminderStart | undefined {
  if (typeof raw !== 'object' || raw === null) {
    return undefined;
  }
  const value: Readonly<Record<string, unknown>> = { ...raw };
  const sinceMs = value['sinceMs'];
  if (typeof sinceMs !== 'number' || !Number.isSafeInteger(sinceMs) || sinceMs < 0) {
    return undefined;
  }
  try {
    return { sinceMs, head: parseCommitHash(value['head']) };
  } catch {
    return undefined;
  }
}

export function commitReminderState(clock: CommitReminderClock, changedLines: number | undefined, nowMs: number): CommitReminderState {
  assert(Number.isFinite(nowMs), 'Commit reminder: the time is a number');
  if (changedLines !== undefined) {
    assert(Number.isSafeInteger(changedLines), 'Commit reminder: changed lines are a whole number');
    assert(changedLines >= 0, 'Commit reminder: changed lines are not negative');
  }
  if (clock.kind === 'clean') {
    return { kind: 'quiet', dueAtMs: undefined };
  }
  const dot = commitReminderDot(commitReminderChanges(clock, 1, changedLines, nowMs));
  assert(dot.kind !== 'none', 'Commit reminder: a dirty clock always has a dot');
  switch (dot.kind) {
    case 'grey': {
      const dueAtMs = clock.sinceMs + COMMIT_REMINDER_INTERVAL_MS;
      assert(dueAtMs > clock.sinceMs, 'Commit reminder: a reminder is due after the work became uncommitted');
      assert(nowMs < dueAtMs, 'Commit reminder: a grey dot is not due yet');
      return { kind: 'quiet', dueAtMs };
    }
    case 'colour':
      if (dot.reason === 'lines') {
        assert(changedLines !== undefined, 'Commit reminder: a lines reminder has a count');
        assert(changedLines >= COMMIT_REMINDER_LINES, 'Commit reminder: a lines reminder is at the threshold');
        return { kind: 'lines', lines: changedLines };
      }
      return { kind: 'time', sinceMs: clock.sinceMs };
    default: {
      const exhaustive: never = dot;
      return exhaustive;
    }
  }
}

export function commitReminderChanges(
  clock: CommitReminderClock,
  changedFiles: number,
  changedLines: number | undefined,
  nowMs: number,
): CommitReminderChanges {
  assert(Number.isFinite(nowMs), 'Commit reminder: the time is a number');
  if (clock.kind === 'clean') {
    return { changedFiles: 0, changedLines: 0, oldestChangeAgeMs: undefined };
  }
  assert(changedFiles >= 1, 'Commit reminder: uncommitted work is at least one changed file');
  return { changedFiles, changedLines, oldestChangeAgeMs: Math.max(nowMs - clock.sinceMs, 0) };
}

export function nextCommitReminderRefreshMs(sinceMs: number, nowMs: number): number {
  assert(Number.isFinite(sinceMs), 'Commit reminder: the time is a number');
  assert(nowMs >= sinceMs, 'Commit reminder: the work became uncommitted before now');
  const minutes = Math.floor((nowMs - sinceMs) / 60_000);
  const minutesNext = minutes < 60 ? minutes + 1 : (Math.floor(minutes / 60) + 1) * 60;
  const refreshMs = sinceMs + minutesNext * 60_000;
  assert(refreshMs > nowMs, 'Commit reminder: the next refresh is ahead');
  return refreshMs;
}

export function commitReminderDuration(durationMs: number, format: Pick<Formatters, 'formatNumber'>): string {
  assert(Number.isFinite(durationMs), 'Commit reminder: a duration is a number');
  assert(durationMs >= 0, 'Commit reminder: a duration is not negative');
  const minutes = Math.floor(durationMs / 60_000);
  if (minutes < 60) {
    return format.formatNumber(minutes, { style: 'unit', unit: 'minute', unitDisplay: 'long' });
  }
  return format.formatNumber(Math.floor(minutes / 60), { style: 'unit', unit: 'hour', unitDisplay: 'long' });
}

export const COMMIT_REMINDER_START_SPEC: ProjectPreferenceSpec<CommitReminderStart> = {
  storageKey: 'stacki.git.uncommittedSince',
  projectsMax: COMMIT_TYPE_PROJECTS_MAX,
  parseValue: parseCommitReminderStart,
};

export interface CommitReminder {
  readonly state: CommitReminderState;
  readonly nowMs: number;
  readonly dot: CommitReminderDot;
}

export const QUIET_COMMIT_REMINDER: CommitReminder = { state: { kind: 'quiet', dueAtMs: undefined }, nowMs: 0, dot: NO_COMMIT_REMINDER_DOT };

export function commitReminderText(reminder: CommitReminder, translate: Translator, format: Pick<Formatters, 'formatNumber'>): string | undefined {
  const { state } = reminder;
  switch (state.kind) {
    case 'quiet':
      return undefined;
    case 'time':
      return translate('git.reminder.chip', { duration: commitReminderDuration(reminder.nowMs - state.sinceMs, format) });
    case 'lines':
      return translate('git.reminder.lines', { count: state.lines });
    default: {
      const exhaustive: never = state;
      return exhaustive;
    }
  }
}

export function commitReminderHint(reminder: CommitReminder, translate: Translator): string | undefined {
  const { dot } = reminder;
  switch (dot.kind) {
    case 'none':
      return undefined;
    case 'grey':
      return translate(dot.hint, { lines: COMMIT_REMINDER_LINES });
    case 'colour':
      return translate(dot.hint);
    default: {
      const exhaustive: never = dot;
      return exhaustive;
    }
  }
}

export function commitReminderDotLabel(reminder: CommitReminder, translate: Translator, format: Pick<Formatters, 'formatNumber'>): string | undefined {
  const { dot } = reminder;
  switch (dot.kind) {
    case 'none':
      return undefined;
    case 'grey':
      return translate(dot.label);
    case 'colour': {
      const reason = commitReminderText(reminder, translate, format);
      assert(reason !== undefined, 'Commit reminder: a coloured dot has a sentence to say');
      return translate(dot.label, { reason });
    }
    default: {
      const exhaustive: never = dot;
      return exhaustive;
    }
  }
}

type Repository = IpcResults['git:info'] | undefined;

export function useCommitReminder(info: Repository, project: GitProject): CommitReminder {
  const projectKey = commitTypeProjectKey(project);
  const [tracked, setTracked] = useState(() => ({ projectKey, clock: CLEAN_CLOCK }));
  const [nowMs, setNowMs] = useState(() => Date.now());
  const clock = tracked.projectKey === projectKey ? tracked.clock : CLEAN_CLOCK;
  const worktree = worktreeOf(info);
  const head = info?.isRepo ? info.head : undefined;
  const counts = useHeldCounts(info, projectKey);
  useEffect(() => {
    if (worktree === 'unknown') {
      return;
    }
    const read: CommitReminderRead = worktree === 'dirty' ? { kind: 'dirty', head } : { kind: 'clean' };
    const kept = loadProjectPreference(COMMIT_REMINDER_START_SPEC, projectKey);
    setTracked((previous) => {
      const base = previous.projectKey === projectKey ? previous.clock : CLEAN_CLOCK;
      const next = nextCommitReminderClock(base, read, Date.now(), kept);
      return next === previous.clock ? previous : { projectKey, clock: next };
    });
  }, [worktree, head, projectKey]);
  useEffect(() => {
    if (worktree === 'clean' && clock.kind === 'clean') {
      forgetProjectPreference(COMMIT_REMINDER_START_SPEC, projectKey);
    }
    if (worktree === 'dirty' && clock.kind === 'dirty' && clock.head !== undefined) {
      saveProjectPreference(COMMIT_REMINDER_START_SPEC, projectKey, { sinceMs: clock.sinceMs, head: clock.head });
    }
  }, [worktree, clock, projectKey]);
  const shownClock = worktree === 'clean' ? CLEAN_CLOCK : clock;
  const state = commitReminderState(shownClock, counts.lines, nowMs);
  const dot = commitReminderDot(commitReminderChanges(shownClock, Math.max(counts.files, 1), counts.lines, nowMs));
  const wakeAtMs = wakeAtOf(state, nowMs);
  useEffect(() => {
    if (wakeAtMs === undefined) {
      return undefined;
    }
    const delayMs = Math.max(wakeAtMs - Date.now(), 0);
    assert(delayMs <= COMMIT_REMINDER_INTERVAL_MS, 'Commit reminder: the wait is at most the interval');
    const timer = setTimeout(() => setNowMs(Date.now()), delayMs);
    return () => clearTimeout(timer);
  }, [wakeAtMs]);
  return { state, nowMs, dot };
}

interface HeldCounts {
  readonly projectKey: string;
  readonly files: number;
  readonly lines: number | undefined;
}

function useHeldCounts(info: Repository, projectKey: string): HeldCounts {
  const [held, setHeld] = useState<HeldCounts>(() => ({ projectKey, files: 1, lines: undefined }));
  const worktree = worktreeOf(info);
  const files = changedFilesOf(info);
  const lines = countedLines(info?.isRepo ? info.changedLines : undefined);
  useEffect(() => {
    if (worktree === 'unknown') {
      return;
    }
    setHeld((previous) => {
      if (previous.projectKey === projectKey && previous.files === files && previous.lines === lines) {
        return previous;
      }
      return { projectKey, files, lines };
    });
  }, [worktree, projectKey, files, lines]);
  if (worktree !== 'unknown') {
    return { projectKey, files, lines };
  }
  if (held.projectKey === projectKey) {
    return held;
  }
  return { projectKey, files: 1, lines: undefined };
}

function changedFilesOf(info: Repository): number {
  if (info === undefined || !info.isRepo || !info.dirty) {
    return 0;
  }
  return Math.max(info.dirtyFiles?.length ?? 1, 1);
}

function wakeAtOf(state: CommitReminderState, nowMs: number): number | undefined {
  switch (state.kind) {
    case 'quiet':
      return state.dueAtMs;
    case 'time':
      return nextCommitReminderRefreshMs(state.sinceMs, nowMs);
    case 'lines':
      return undefined;
    default: {
      const exhaustive: never = state;
      return exhaustive;
    }
  }
}

function countedLines(changedLines: number | undefined): number | undefined {
  if (changedLines === undefined || !Number.isSafeInteger(changedLines) || changedLines < 0) {
    return undefined;
  }
  return changedLines;
}

function worktreeOf(info: Repository): 'dirty' | 'clean' | 'unknown' {
  if (info === undefined) {
    return 'unknown';
  }
  if (info.isRepo) {
    return info.dirty ? 'dirty' : 'clean';
  }
  return 'clean';
}
