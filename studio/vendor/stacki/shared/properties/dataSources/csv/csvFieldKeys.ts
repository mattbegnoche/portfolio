
import { assert } from '../../../core/assert';
import { CSV_LIMITS } from './csvLimits';

export function csvFieldKeyOf(name: string): string {
  const words = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word !== '');
  const key = words.map((word, index) => (index === 0 ? word.toLowerCase() : word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())).join('');
  if (key === '') {
    return 'column';
  }
  return /^\p{N}/u.test(key) ? `column${key}` : key;
}

export function csvFieldKeys(names: readonly string[]): readonly string[] {
  assert(names.length <= CSV_LIMITS.columnsMax, 'csvFieldKeys: a header is bounded by the column limit');
  const taken = new Set<string>();
  const keys = names.map((name) => {
    const base = csvFieldKeyOf(name);
    let key = base;
    for (let suffix = 2; taken.has(key) && suffix <= CSV_LIMITS.columnsMax + 1; suffix += 1) {
      key = `${base}${suffix}`;
    }
    taken.add(key);
    return key;
  });
  assert(taken.size === keys.length, 'csvFieldKeys: every key is unique');
  return keys;
}

export function csvSlugOf(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
}
