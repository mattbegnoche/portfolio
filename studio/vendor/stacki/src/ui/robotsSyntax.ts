import { StreamLanguage, type Language } from '@codemirror/language';
import { tags as t } from '@lezer/highlight';

const TOKEN_TAGS = { comment: t.comment, property: t.propertyName, string: t.string, punctuation: t.punctuation } as const;

export const robotsLanguage: Language = StreamLanguage.define<{ afterColon: boolean }>({
  name: 'robots',
  startState: () => ({ afterColon: false }),
  copyState: (state) => ({ ...state }),
  token(stream, state) {
    if (stream.sol()) {
      // eslint-disable-next-line no-param-reassign -- StreamParser advances its state in place.
      state.afterColon = false;
    }
    if (stream.eatSpace()) {
      // eslint-disable-next-line stacki/no-null -- StreamParser spells "no style" as null.
      return null;
    }
    if (stream.eat('#')) {
      stream.skipToEnd();
      return 'comment';
    }
    if (state.afterColon) {
      stream.match(/^[^#]+/);
      return 'string';
    }
    if (stream.eat(':')) {
      // eslint-disable-next-line no-param-reassign -- StreamParser advances its state in place.
      state.afterColon = true;
      return 'punctuation';
    }
    if (stream.match(/^[A-Za-z][A-Za-z0-9_-]*(?=\s*:)/)) {
      return 'property';
    }
    stream.skipToEnd();
    // eslint-disable-next-line stacki/no-null -- StreamParser spells "no style" as null.
    return null;
  },
  tokenTable: TOKEN_TAGS,
});
