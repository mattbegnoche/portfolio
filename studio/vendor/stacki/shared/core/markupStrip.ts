
import { assert } from './assert';

const HTML_COMMENT = /<!--[\s\S]*?--!?>/g;

const RAW_TEXT_ELEMENTS = {
  script: /<script\b[^>]*>[\s\S]*?<\/script\b[^>]*>/gi,
  style: /<style\b[^>]*>[\s\S]*?<\/style\b[^>]*>/gi,
  template: /<template\b[^>]*>[\s\S]*?<\/template\b[^>]*>/gi,
  noscript: /<noscript\b[^>]*>[\s\S]*?<\/noscript\b[^>]*>/gi,
} as const;

export type RawTextElement = keyof typeof RAW_TEXT_ELEMENTS;

export function removeUntilStable(text: string, pattern: RegExp): string {
  assert(pattern.global, 'removeUntilStable: the pattern removes every match in a pass');
  let current = text;
  let previous: string;
  let passesLeft = text.length + 1;
  do {
    assert(passesLeft > 0, 'removeUntilStable: every changing pass shortens the text');
    passesLeft -= 1;
    previous = current;
    current = current.replace(pattern, '');
  } while (current !== previous);
  assert(current.length <= text.length, 'removeUntilStable: removing never lengthens the text');
  return current;
}

export function withoutHtmlComments(markup: string): string {
  return removeUntilStable(markup, HTML_COMMENT);
}

export function withoutRawTextElements(markup: string, names: readonly RawTextElement[], options: { readonly comments: 'remove' | 'keep' }): string {
  assert(names.length > 0, 'withoutRawTextElements: at least one element is named');
  let current = markup;
  let previous: string;
  let passesLeft = markup.length + 1;
  do {
    assert(passesLeft > 0, 'withoutRawTextElements: every changing pass shortens the markup');
    passesLeft -= 1;
    previous = current;
    for (const name of names) {
      current = removeUntilStable(current, RAW_TEXT_ELEMENTS[name]);
    }
    if (options.comments === 'remove') {
      current = removeUntilStable(current, HTML_COMMENT);
    }
  } while (current !== previous);
  return current;
}
