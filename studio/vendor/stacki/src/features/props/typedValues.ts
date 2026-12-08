
import { assert } from '../../../shared/core/assert';
import { LIMITS } from '../../../shared/core/limits';
import { calendarValue } from '../../ui/dateFieldModel';

const DATE_CALL = /^new\s+Date\s*\(\s*(['"])([^'"\\\n]*)\1\s*\)$/;

export function dateOfExpression(expression: string): string | undefined {
  assert(expression.length <= LIMITS.attrCharsMax, 'dateOfExpression: an attribute value is bounded');
  const match = DATE_CALL.exec(expression.trim());
  const words = match?.[2];
  if (words === undefined) {
    return undefined;
  }
  return calendarValue(words) === undefined ? undefined : words;
}

export function dateExpression(words: string): string {
  const trimmed = words.trim();
  assert(trimmed !== '', 'dateExpression: an empty date is no value, not a Date');
  assert(!/['"\\\n]/.test(trimmed), 'dateExpression: calendar words hold no quotes');
  const expression = `new Date(${JSON.stringify(trimmed)})`;
  assert(dateOfExpression(expression) === trimmed || calendarValue(trimmed) === undefined, 'dateExpression: the words read back');
  return expression;
}
