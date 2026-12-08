import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

import { assert } from '../../../shared/core/assert';
import { err, ok, type Result } from '../../../shared/core/result';
import type { StepDirection } from '../../../shared/properties/cmsSources/csvSourceContract';
import { createProjectText, writeProjectText } from '../../../../../src/features/cms/cmsHost';

export const SOURCE_STEP_LIMITS = {
  stepsMax: 100,
  filesPerStepMax: 4,
  textBytesMax: 8 * 1024 * 1024,
} as const satisfies Record<string, number>;

export interface FileChange {
  readonly file: string;
  readonly before: string | undefined;
  readonly after: string | undefined;
}

export type StepProblem = 'changed' | 'filesystem';

export function readProjectFile(root: string, file: string): string | undefined {
  const absolute = insideProject(root, file);
  let size: number;
  try {
    size = fs.statSync(absolute).size;
  } catch {
    return undefined;
  }
  if (size > SOURCE_STEP_LIMITS.textBytesMax) {
    throw new Error(`${file} is too large to change here.`);
  }
  return fs.readFileSync(absolute, 'utf8');
}

export function writeStep(root: string, changes: readonly FileChange[]): Result<void, StepProblem> {
  assert(changes.length > 0, 'A step changes something');
  assert(changes.length <= SOURCE_STEP_LIMITS.filesPerStepMax, 'A step changes a few files');
  for (const change of changes) {
    if (readProjectFile(root, change.file) !== change.before) {
      return err('changed');
    }
  }
  const written: FileChange[] = [];
  try {
    for (const change of changes) {
      written.push(change);
      applyChange(root, change);
    }
  } catch (failure: unknown) {
    console.warn('A CMS source change could not be written.', String(failure));
    for (const change of written.reverse()) {
      try {
        applyChange(root, { file: change.file, before: readProjectFile(root, change.file), after: change.before });
      } catch (error: unknown) {
        console.warn('A file could not be put back.', change.file, String(error));
      }
    }
    return err('filesystem');
  }
  for (const change of changes) {
    assert(readProjectFile(root, change.file) === change.after, 'A written step reads back as written');
  }
  return ok(undefined);
}

function applyChange(root: string, change: FileChange): void {
  const absolute = insideProject(root, change.file);
  if (change.after === undefined) {
    fs.rmSync(absolute);
    return;
  }
  if (change.before === undefined) {
    fs.mkdirSync(path.dirname(absolute), { recursive: true });
    createProjectText(absolute, change.after);
    return;
  }
  writeProjectText(absolute, change.after, change.before);
}

function insideProject(root: string, file: string): string {
  assert(path.isAbsolute(root), 'A step writes a project by its full path');
  const absolute = path.resolve(root, file);
  assert(absolute.startsWith(`${path.resolve(root)}${path.sep}`), 'A step writes only inside its project');
  return absolute;
}

export function inverted(changes: readonly FileChange[]): readonly FileChange[] {
  return [...changes].reverse().map((change) => ({ file: change.file, before: change.after, after: change.before }));
}

const steps = new Map<string, readonly FileChange[]>();

export function recordStep(changes: readonly FileChange[]): string {
  assert(changes.length > 0, 'An undo step changes something');
  const token = randomUUID();
  steps.set(token, changes);
  for (const oldest of steps.keys()) {
    if (steps.size <= SOURCE_STEP_LIMITS.stepsMax) {
      break;
    }
    steps.delete(oldest);
  }
  assert(steps.size <= SOURCE_STEP_LIMITS.stepsMax, 'The undo steps stay bounded');
  return token;
}

export function replayStep(root: string, token: string, direction: StepDirection): Result<void, StepProblem | 'gone'> {
  const changes = steps.get(token);
  if (changes === undefined) {
    return err('gone');
  }
  return writeStep(root, direction === 'undo' ? inverted(changes) : changes);
}

export function realChanges(changes: readonly FileChange[]): readonly FileChange[] {
  return changes.filter((change) => change.before !== change.after);
}
