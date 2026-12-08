import { assert } from '../../../shared/core/assert';
import { APP_FILE_LIMITS, type AppFileAnswer, type AppFileOperation, type AppFileState } from '../../../shared/properties/appFiles';
import type { AppsResult } from '../../../shared/properties/apps';
import type { AppEditOutcome, AppStepBegin, AppStepOutcome } from '../../../shared/properties/appsRpc';
import type { AppHostCommands, AppSession } from './appRpcHost';

export interface AppHostStep {
  readonly label: string;
  readonly mergeKey: string | undefined;
  readonly snapshotChars: number;
  readonly undo: () => Promise<void>;
  readonly redo: () => Promise<void>;
}

type StepFileAnswer = AppsResult<AppFileAnswer>;

interface Span<T> {
  readonly before: T;
  readonly after: T;
}

interface StepChanges {
  readonly files: ReadonlyMap<string, Span<AppFileState>>;
  readonly storage: ReadonlyMap<string, Span<string | undefined>>;
}

interface OpenStep {
  readonly appId: string;
  readonly begin: AppStepBegin;
  readonly host: AppHostCommands;
  readonly files: Map<string, Span<AppFileState>>;
  readonly storage: Map<string, Span<string | undefined>>;
  failure: string | undefined;
  queue: Promise<unknown>;
}

interface RecordedStep {
  readonly appId: string;
  readonly host: AppHostCommands;
  readonly begin: AppStepBegin;
  readonly changes: StepChanges;
}

const openSteps = new WeakMap<AppSession, OpenStep>();
const recordedSteps = new WeakMap<() => unknown, RecordedStep>();

export function stepOpen(session: AppSession): boolean {
  return openSteps.has(session);
}

export function beginAppStep(session: AppSession, host: AppHostCommands, begin: AppStepBegin): AppEditOutcome {
  if (openSteps.has(session)) {
    throw new Error('A step is already open: history.step does not nest, and one frame runs one step at a time');
  }
  openSteps.set(session, {
    appId: session.app.manifest.id,
    begin,
    host,
    files: new Map(),
    storage: new Map(),
    failure: undefined,
    queue: Promise.resolve(),
  });
  return { applied: true };
}

export async function endAppStep(session: AppSession, outcome: AppStepOutcome): Promise<AppEditOutcome> {
  const step = openSteps.get(session);
  if (step === undefined) {
    throw new Error('No step is open: call history.begin first');
  }
  openSteps.delete(session);
  await step.queue.catch(() => undefined);
  const changes: StepChanges = { files: step.files, storage: step.storage };
  switch (outcome) {
    case 'abort':
      await putBack(step.host, step.appId, changes);
      return { applied: true };
    case 'commit': {
      if (step.failure !== undefined) {
        await putBack(step.host, step.appId, changes);
        return { applied: false, reason: step.failure };
      }
      if (changes.files.size + changes.storage.size === 0) {
        return { applied: true };
      }
      step.host.recordStep?.(recordedStep(step.appId, step.host, step.begin, changes));
      return { applied: true };
    }
    default: {
      const exhaustive: never = outcome;
      return exhaustive;
    }
  }
}

export function failOpenStep(session: AppSession, reason: string): void {
  const step = openSteps.get(session);
  if (step !== undefined) {
    step.failure ??= reason;
  }
}

export function forgetAppStep(session: AppSession): void {
  openSteps.delete(session);
}

export async function abandonAppStep(session: AppSession): Promise<void> {
  if (openSteps.has(session)) {
    await endAppStep(session, 'abort');
  }
}

export function stepFileChange(session: AppSession, operation: AppFileOperation, run: () => Promise<StepFileAnswer>): Promise<StepFileAnswer> | undefined {
  assert(operation.kind !== 'list', 'A listing is not a change');
  assert(operation.kind !== 'read', 'A read is not a change');
  const step = openSteps.get(session);
  if (step === undefined) {
    return undefined;
  }
  return inOrder(session, async () => {
    if (step.failure !== undefined) {
      return { ok: false, message: earlierFailure(step.failure) };
    }
    const answer = await run();
    if (!answer.ok) {
      step.failure = answer.message;
      return answer;
    }
    assert(answer.value.kind === 'changed', 'A change answers with the change');
    const change = answer.value.change;
    assert(change.before.length === change.after.length, 'A change records each path before and after');
    const touched = new Set([...step.files.keys(), ...change.paths]);
    if (touched.size > APP_FILE_LIMITS.restorePathsMax) {
      await restoreNow(step, change.before);
      step.failure = `One step changes at most ${APP_FILE_LIMITS.restorePathsMax} paths; this one reached ${touched.size}`;
      return { ok: false, message: step.failure };
    }
    for (const [index, before] of change.before.entries()) {
      const after = change.after[index];
      assert(after !== undefined, 'Each path has its state after the change');
      assert(after.path === before.path, 'A change records one path before and after at one index');
      step.files.set(before.path, { before: step.files.get(before.path)?.before ?? before, after });
    }
    assert(step.files.size <= APP_FILE_LIMITS.restorePathsMax, 'An open step holds at most the paths one undo step restores');
    return answer;
  });
}

export function stepStorageSet(session: AppSession, key: string, value: string | undefined): Promise<AppEditOutcome> | undefined {
  const step = openSteps.get(session);
  if (step === undefined) {
    return undefined;
  }
  return inOrder(session, async () => {
    if (step.failure !== undefined) {
      return { applied: false, reason: earlierFailure(step.failure) };
    }
    const before = step.storage.has(key) ? step.storage.get(key)?.before : await step.host.storage.get(step.appId, 'project', key);
    const outcome = await step.host.storage.set(step.appId, 'project', key, value, 'app');
    if (!outcome.applied) {
      step.failure = outcome.reason;
      return outcome;
    }
    step.storage.set(key, { before, after: value });
    return outcome;
  });
}

function inOrder<T>(session: AppSession, change: () => Promise<T>): Promise<T> {
  const step = openSteps.get(session);
  assert(step !== undefined, 'A change joins a step that is open');
  const next = step.queue.then(change, change);
  step.queue = next.catch((error: unknown) => {
    step.failure ??= error instanceof Error ? error.message : String(error);
  });
  return next;
}

async function restoreNow(step: OpenStep, states: readonly AppFileState[]): Promise<void> {
  const files = step.host.files;
  assert(files !== undefined, 'A change that ran has the host that ran it');
  const restored = await files.run(step.appId, { kind: 'restore', states }, { kind: 'none' });
  if (!restored.ok) {
    throw new Error(restored.message);
  }
}

function earlierFailure(reason: string): string {
  return `An earlier change in this step failed, so it will be put back: ${reason}`;
}

function recordedStep(appId: string, host: AppHostCommands, begin: AppStepBegin, changes: StepChanges): AppHostStep {
  const undo = (): Promise<void> => putBack(host, appId, changes);
  const redo = (): Promise<void> => apply(host, appId, changes, 'after');
  recordedSteps.set(undo, { appId, host, begin, changes });
  return {
    label: begin.label,
    mergeKey: begin.merge === undefined ? undefined : `app-step:${appId}:${begin.merge}`,
    snapshotChars: snapshotChars(changes),
    undo,
    redo,
  };
}

export function foldAppSteps(later: AppHostStep, earlierUndo: () => unknown): AppHostStep | undefined {
  const earlier = recordedSteps.get(earlierUndo);
  const last = recordedSteps.get(later.undo);
  if (earlier === undefined) {
    return undefined;
  }
  if (last === undefined) {
    return undefined;
  }
  if (earlier.appId !== last.appId) {
    return undefined;
  }
  const folded = foldChanges(earlier.changes, last.changes);
  if (folded.files.size > APP_FILE_LIMITS.restorePathsMax) {
    return undefined;
  }
  return recordedStep(last.appId, last.host, last.begin, folded);
}

function foldChanges(earlier: StepChanges, later: StepChanges): StepChanges {
  return { files: foldSpans(earlier.files, later.files), storage: foldSpans(earlier.storage, later.storage) };
}

function foldSpans<T>(earlier: ReadonlyMap<string, Span<T>>, later: ReadonlyMap<string, Span<T>>): ReadonlyMap<string, Span<T>> {
  const folded = new Map(earlier);
  for (const [name, span] of later) {
    const first = earlier.get(name);
    folded.set(name, first === undefined ? span : { before: first.before, after: span.after });
  }
  assert(folded.size >= earlier.size, 'A fold keeps every earlier path');
  assert(folded.size >= later.size, 'A fold keeps every later path');
  return folded;
}

function putBack(host: AppHostCommands, appId: string, changes: StepChanges): Promise<void> {
  return apply(host, appId, changes, 'before');
}

async function apply(host: AppHostCommands, appId: string, changes: StepChanges, side: keyof Span<unknown>): Promise<void> {
  if (changes.files.size > 0) {
    const files = host.files;
    assert(files !== undefined, 'A step that changed files has the host that changed them');
    const states = [...changes.files.values()].map((span) => span[side]);
    const restored = await files.run(appId, { kind: 'restore', states }, { kind: 'none' });
    if (!restored.ok) {
      throw new Error(restored.message);
    }
  }
  for (const [key, span] of changes.storage) {
    const outcome = await host.storage.set(appId, 'project', key, span[side], 'history');
    if (!outcome.applied) {
      throw new Error(outcome.reason);
    }
  }
}

function snapshotChars(changes: StepChanges): number {
  let chars = 0;
  for (const span of changes.files.values()) {
    for (const state of [span.before, span.after]) {
      if (state.kind === 'file') {
        chars += state.base64.length;
      }
    }
  }
  assert(chars >= 0, 'A snapshot has a size');
  return chars;
}
