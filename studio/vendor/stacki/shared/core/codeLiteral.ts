
import { assert } from './assert';

const UNSAFE_CODE_CHARACTERS: Readonly<Record<string, string>> = {
  '<': '\\u003C',
  '>': '\\u003E',
  '/': '\\u002F',
  '\u2028': '\\u2028',
  '\u2029': '\\u2029',
};

export function codeLiteral(value: unknown): string {
  const json: unknown = JSON.stringify(value);
  assert(typeof json === 'string', 'codeLiteral: the value has a JSON form');
  const literal = json.replace(/[<>/\u2028\u2029]/g, (character) => UNSAFE_CODE_CHARACTERS[character] ?? character);
  assert(!/[<>/\u2028\u2029]/.test(literal), 'codeLiteral: no unsafe character is left');
  return literal;
}

export type StringQuote = '"' | "'" | '`';

export function isStringQuote(character: string): character is StringQuote {
  return character === '"' || character === "'" || character === '`';
}

const SIMPLE_ESCAPES: Readonly<Record<string, string>> = { '\\\\': '\\', '\\/': '/', "\\'": "'", '\\"': '"', '\\`': '`' };

export function plainStringBody(body: string): string | undefined {
  let plain = '';
  for (let index = 0; index < body.length; index += 1) {
    const character = body.charAt(index);
    if (character === '\\') {
      const meaning = SIMPLE_ESCAPES[body.slice(index, index + 2)];
      if (meaning === undefined) {
        return undefined;
      }
      plain += meaning;
      index += 1;
    } else {
      plain += character;
    }
  }
  assert(plain.length <= body.length, 'plainStringBody: decoding never lengthens the text');
  return plain;
}

export function stringBody(text: string, quote: StringQuote, options: { readonly escapedSlashes: boolean }): string {
  if (quote !== '`') {
    assert(!/[\r\n\u2028\u2029]/.test(text), 'stringBody: a quoted literal holds no line break');
  }
  let body = text.replace(/\\/g, '\\\\');
  body = body.split(quote).join(`\\${quote}`);
  if (options.escapedSlashes) {
    body = body.split('/').join('\\/');
  }
  assert(plainStringBody(body) === text, 'stringBody: the body reads back as the text');
  return body;
}
