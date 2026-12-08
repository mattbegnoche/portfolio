import { assert } from '../../core/assert';
import { err, ok, type Result } from '../../core/result';
import { FONT_LIMITS } from './fontLimits';
import { isCssVariable, isFamilyName } from './fontNames';

export const RENAME_REFUSALS = ['empty', 'too-long', 'shape', 'unchanged', 'taken'] as const;
export type RenameRefusal = (typeof RENAME_REFUSALS)[number];

const NEW_VARIABLE = /^--[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function isNewFontVariable(value: string): boolean {
  return value.length <= FONT_LIMITS.nameCharsMax && NEW_VARIABLE.test(value) && isCssVariable(value);
}

export function variableDraft(typed: string): string {
  const trimmed = typed.trim();
  return trimmed.length === 0 || trimmed.startsWith('--') ? trimmed : `--${trimmed}`;
}

export function checkVariableRename(typed: string, current: string, taken: ReadonlySet<string>): Result<string, RenameRefusal> {
  assert(isCssVariable(current), 'A font being renamed has a CSS variable');
  const draft = variableDraft(typed);
  if (draft.length === 0 || draft === '--') {
    return err('empty');
  }
  if (draft.length > FONT_LIMITS.nameCharsMax) {
    return err('too-long');
  }
  if (draft === current) {
    return err('unchanged');
  }
  if (!isNewFontVariable(draft)) {
    return err('shape');
  }
  if (taken.has(draft)) {
    return err('taken');
  }
  assert(draft.startsWith('--'), 'A checked variable is a custom property');
  return ok(draft);
}

export function checkFamilyRename(typed: string, current: string, others: readonly string[]): Result<string, RenameRefusal> {
  assert(others.length <= FONT_LIMITS.familiesMax, 'Configured fonts are bounded');
  const draft = typed.trim();
  if (draft.length === 0) {
    return err('empty');
  }
  if (draft.length > FONT_LIMITS.nameCharsMax) {
    return err('too-long');
  }
  if (draft === current) {
    return err('unchanged');
  }
  if (!isFamilyName(draft)) {
    return err('shape');
  }
  const lower = draft.toLowerCase();
  if (others.some((name) => name.toLowerCase() === lower)) {
    return err('taken');
  }
  return ok(draft);
}
