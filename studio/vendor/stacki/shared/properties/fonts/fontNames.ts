import { assert } from '../../core/assert';
import { FONT_LIMITS } from './fontLimits';

export const GENERIC_FAMILIES = [
  'serif',
  'sans-serif',
  'monospace',
  'cursive',
  'fantasy',
  'system-ui',
  'ui-serif',
  'ui-sans-serif',
  'ui-monospace',
  'ui-rounded',
  'math',
  'emoji',
  'fangsong',
  '-apple-system',
  'blinkmacsystemfont',
] as const;

export const SYSTEM_FONTS = [
  'Arial',
  'Georgia',
  'Helvetica',
  'Helvetica Neue',
  'Impact',
  'Palatino Linotype',
  'Segoe UI',
  'Tahoma',
  'Times New Roman',
  'Trebuchet MS',
  'Verdana',
  'Courier New',
  'Courier',
  'Menlo',
  'Monaco',
  'Consolas',
  'SF Mono',
  'Lucida Grande',
  'Lucida Console',
  'Calibri',
  'Cambria',
  'Candara',
  'Gill Sans',
  'Optima',
  'Garamond',
  'Baskerville',
  'Didot',
  'Futura',
  'Roboto',
  'Noto Sans',
  'Ubuntu',
  'Cantarell',
  'Apple Color Emoji',
  'Segoe UI Emoji',
] as const;

export const FALLBACKS = ['sans-serif', 'serif', 'monospace'] as const;
export type Fallback = (typeof FALLBACKS)[number];

const CSS_VARIABLE = /^--[A-Za-z][A-Za-z0-9-]*$/;

export function isCssVariable(value: string): boolean {
  return value.length <= FONT_LIMITS.nameCharsMax && CSS_VARIABLE.test(value);
}

export function isFamilyName(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed === value && value.length <= FONT_LIMITS.nameCharsMax && /^[\p{L}\p{N} _.&+-]+$/u.test(value);
}

export function slugOf(family: string): string | undefined {
  const slug = family
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return slug.length === 0 ? undefined : slug;
}

export function cssVariableFor(family: string): string {
  const slug = slugOf(family) ?? 'custom';
  const variable = `--font-${slug}`;
  assert(isCssVariable(variable), 'A suggested variable is a CSS variable');
  return variable;
}

export function isBuiltInFamily(name: string): boolean {
  const lower = name.trim().toLowerCase();
  return GENERIC_FAMILIES.some((each) => each === lower) || SYSTEM_FONTS.some((each) => each.toLowerCase() === lower);
}

function editDistance(first: string, second: string, limit: number): number {
  assert(first.length <= FONT_LIMITS.nameCharsMax, 'Names compared are bounded');
  assert(second.length <= FONT_LIMITS.nameCharsMax, 'Names compared are bounded');
  let previous = Array.from({ length: second.length + 1 }, (_, index) => index);
  for (let row = 1; row <= first.length; row += 1) {
    const current = [row];
    let best = row;
    for (let column = 1; column <= second.length; column += 1) {
      const cost = first[row - 1] === second[column - 1] ? 0 : 1;
      const value = Math.min((previous[column] ?? 0) + 1, (current[column - 1] ?? 0) + 1, (previous[column - 1] ?? 0) + cost);
      current.push(value);
      best = Math.min(best, value);
    }
    if (best > limit) {
      return best;
    }
    previous = current;
  }
  return previous[second.length] ?? limit + 1;
}

export function closestName(asked: string, known: readonly string[]): string | undefined {
  const target = asked.toLowerCase();
  const limit = Math.max(2, Math.floor(target.length / 3));
  let best: { readonly name: string; readonly distance: number } | undefined;
  for (const name of known) {
    if (name.length > FONT_LIMITS.nameCharsMax || target.length > FONT_LIMITS.nameCharsMax) {
      continue;
    }
    const distance = editDistance(target, name.toLowerCase(), limit);
    if (distance <= limit && (best === undefined || distance < best.distance)) {
      best = { name, distance };
    }
  }
  return best?.name;
}
