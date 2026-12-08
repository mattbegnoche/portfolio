
export const FEED_LIMITS = {
  bytesMax: 5 * 1024 * 1024,
  itemsMax: 1000,
  depthMax: 32,
  nodesMax: 200_000,
  attributesMax: 32,
  attributeCharsMax: 4096,
  nameCharsMax: 128,
  textCharsMax: 1_000_000,
  fieldCharsMax: 100_000,
  titleCharsMax: 1000,
  urlCharsMax: 2048,
  categoriesMax: 32,
  categoryCharsMax: 200,
  authorCharsMax: 300,
  idCharsMax: 128,
  blankLinesMax: 2,
} as const satisfies Record<string, number>;

export const FEED_PROBLEM_CODES = [
  'too-large',
  'not-utf8',
  'other-encoding',
  'bad-character',
  'doctype-subset',
  'entity-declaration',
  'too-deep',
  'too-many-nodes',
  'too-many-attributes',
  'attribute-too-long',
  'name-too-long',
  'text-too-long',
  'malformed',
  'not-a-feed',
  'too-many-items',
] as const;

export type FeedProblemCode = (typeof FEED_PROBLEM_CODES)[number];

export interface FeedPlace {
  readonly line: number;
  readonly column: number;
}

export interface FeedProblem {
  readonly code: FeedProblemCode;
  readonly at: FeedPlace | undefined;
}

export type FeedResult<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: FeedProblem };

export function feedAssert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error('Feed reader assertion failed: ' + message);
  }
}

export function feedPlaceOf(text: string, index: number): FeedPlace {
  feedAssert(index >= 0, 'A place is inside the text');
  const end = Math.min(index, text.length);
  let line = 1;
  let lineStart = 0;
  for (let i = 0; i < end; i += 1) {
    if (text.charCodeAt(i) === 10) {
      line += 1;
      lineStart = i + 1;
    }
  }
  return { line, column: end - lineStart + 1 };
}

export const FEED_PROBLEM_MESSAGES: { readonly [K in FeedProblemCode]: string } = {
  'too-large': 'This feed is larger than 5 MB.',
  'not-utf8': 'This feed is not valid UTF-8 text.',
  'other-encoding': 'This feed uses a text encoding other than UTF-8.',
  'bad-character': 'This feed contains a character XML does not allow.',
  'doctype-subset': 'This feed declares its own document type, which is not read for safety.',
  'entity-declaration': 'This feed declares its own entities, which are not read for safety.',
  'too-deep': 'This feed nests elements more than 32 deep.',
  'too-many-nodes': 'This feed has more than 200,000 elements.',
  'too-many-attributes': 'An element in this feed has more than 32 attributes.',
  'attribute-too-long': 'An attribute in this feed is longer than 4,096 characters.',
  'name-too-long': 'An element name in this feed is longer than 128 characters.',
  'text-too-long': 'An element in this feed holds more than 1,000,000 characters.',
  malformed: 'This feed is not well-formed XML.',
  'not-a-feed': 'This is XML, but not an RSS or Atom feed.',
  'too-many-items': 'This feed has more than 1,000 items.',
};

export function feedProblemMessage(problem: FeedProblem): string {
  const sentence = FEED_PROBLEM_MESSAGES[problem.code];
  feedAssert(sentence.length > 0, 'Every problem has a sentence');
  return problem.at === undefined ? sentence : sentence + ' (line ' + problem.at.line + ', column ' + problem.at.column + ')';
}
