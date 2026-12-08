import { assert } from '../../shared/core/assert';
import { PLATFORM_LIMITS } from '../../shared/core/limits';

export const HEADING_SLUG_LIMITS = {
  headingsMax: PLATFORM_LIMITS.arrayLengthMax,
  customIdCharsMax: PLATFORM_LIMITS.stringUnitsMax,
} as const;

const REMOVED = /[^\p{L}\p{M}\p{Nd}\p{Nl}\p{Pc} -]/gu;

export function slugOf(text: string): string {
  const slug = text.toLowerCase().replace(REMOVED, '').replace(/ /g, '-');
  assert(!slug.includes(' '), 'A slug holds no space');
  assert(slug.length <= text.length * 3, 'A slug is never much longer than its text');
  return slug;
}

export interface HeadingSource {
  readonly text: string;
  readonly custom: string | undefined;
}

export interface HeadingId {
  readonly id: string;
  readonly custom: boolean;
}

export function headingIds(headings: readonly HeadingSource[]): readonly HeadingId[] {
  assert(headings.length <= HEADING_SLUG_LIMITS.headingsMax, 'headingIds: a bounded number of headings');
  const occurrences = new Map<string, number>();
  const ids = headings.map((heading): HeadingId => {
    if (heading.custom !== undefined) {
      return { id: heading.custom, custom: true };
    }
    const original = slugOf(heading.text);
    let slug = original;
    for (let pass = 0; occurrences.has(slug) && pass <= headings.length; pass++) {
      const count = (occurrences.get(original) ?? 0) + 1;
      occurrences.set(original, count);
      slug = `${original}-${String(count)}`;
    }
    assert(!occurrences.has(slug), 'headingIds: a slug is unique in its document');
    occurrences.set(slug, 0);
    return { id: slug, custom: false };
  });
  assert(ids.length === headings.length, 'headingIds: one id per heading');
  return ids;
}

const CUSTOM_ID = /\s*\{#([^\s{}]+)\}\s*$/;

export function customHeading(text: string): HeadingSource {
  const match = CUSTOM_ID.exec(text);
  const id = match?.[1];
  if (match === null || id === undefined || id.length > HEADING_SLUG_LIMITS.customIdCharsMax) {
    return { text, custom: undefined };
  }
  return { text: text.slice(0, match.index), custom: id };
}
