import { StreamLanguage, type Language, type StringStream } from '@codemirror/language';
import { tags as t } from '@lezer/highlight';
import { assert } from '../../shared/core/assert';

const TOKEN_TAGS = {
  comment: t.comment,
  property: t.propertyName,
  string: t.string,
  number: t.number,
  bool: t.bool,
  null: t.null,
  punctuation: t.punctuation,
} as const;

type TokenName = keyof typeof TOKEN_TAGS;

const NUMBER = /^[-+]?(?:\d[\d_]*(?:\.\d+)?(?:e[-+]?\d+)?|\.inf|\.nan)(?=\s*(?:#|$|,|\]|\}))/i;
const KEY = /^(?:"(?:[^"\\]|\\.)*"|'[^']*'|[^\s#:[\]{},][^#:]*?)(?=\s*:(?:\s|$))/;

function step(stream: StringStream): TokenName | undefined {
  if (stream.eatSpace()) {
    return undefined;
  }
  if (stream.match('#')) {
    stream.skipToEnd();
    return 'comment';
  }
  if (stream.match(/^-(?=\s|$)/) || stream.match(/^[:[\]{},]/)) {
    return 'punctuation';
  }
  if (stream.match(KEY)) {
    return 'property';
  }
  if (stream.match(/^"(?:[^"\\]|\\.)*"?/) || stream.match(/^'[^']*'?/)) {
    return 'string';
  }
  if (stream.match(/^(?:true|false)(?=\s*(?:#|$|,|\]|\}))/i)) {
    return 'bool';
  }
  if (stream.match(/^(?:null|~)(?=\s*(?:#|$|,|\]|\}))/i)) {
    return 'null';
  }
  if (stream.match(NUMBER)) {
    return 'number';
  }
  stream.match(/^[^#]+/);
  if (stream.current() === '') {
    stream.next();
  }
  return 'string';
}

export const yamlLanguage: Language = StreamLanguage.define<Record<string, never>>({
  name: 'yaml',
  startState: () => ({}),
  token(stream) {
    const before = stream.pos;
    const style = step(stream);
    assert(stream.pos > before, 'yaml: every token moves forward');
    // eslint-disable-next-line stacki/no-null -- StreamParser spells "no style" as null.
    return style ?? null;
  },
  tokenTable: TOKEN_TAGS,
});
