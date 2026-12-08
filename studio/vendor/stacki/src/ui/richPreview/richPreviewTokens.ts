
import { assert } from '../../../shared/core/assert';

export type PreviewToken =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'open'; readonly name: string; readonly attributes: ReadonlyMap<string, string>; readonly selfClosing: boolean }
  | { readonly kind: 'close'; readonly name: string };

export const PREVIEW_TOKEN_LIMITS = {
  tokensMax: 4096,
  attributesMax: 32,
  attributeCharsMax: 2048,
  braceDepthMax: 64,
} as const satisfies Record<string, number>;

const DROPPED_WITH_CONTENTS: ReadonlySet<string> = new Set([
  'script',
  'style',
  'iframe',
  'noscript',
  'template',
  'textarea',
  'title',
  'xmp',
  'object',
  'svg',
  'math',
  'frameset',
  'select',
]);

export interface PreviewTokens {
  readonly tokens: readonly PreviewToken[];
  readonly complete: boolean;
}

export function previewTokens(source: string): PreviewTokens {
  const tokens: PreviewToken[] = [];
  let at = 0;
  while (at < source.length && tokens.length < PREVIEW_TOKEN_LIMITS.tokensMax - 1) {
    const open = source.indexOf('<', at);
    if (open === -1) {
      tokens.push({ kind: 'text', text: decodeEntities(source.slice(at)) });
      at = source.length;
      break;
    }
    if (open > at) {
      tokens.push({ kind: 'text', text: decodeEntities(source.slice(at, open)) });
    }
    const read = readMarkup(source, open);
    assert(read.end > open, 'previewTokens: every read moves forward');
    if (read.token !== undefined) {
      tokens.push(read.token);
    }
    at = read.end;
    if (read.token?.kind === 'open' && !read.token.selfClosing && DROPPED_WITH_CONTENTS.has(read.token.name.toLowerCase())) {
      tokens.pop();
      at = endOfDropped(source, at, read.token.name.toLowerCase());
    }
  }
  assert(tokens.length <= PREVIEW_TOKEN_LIMITS.tokensMax, 'previewTokens: token limit holds');
  return { tokens, complete: at >= source.length };
}

interface MarkupRead {
  readonly token: PreviewToken | undefined;
  readonly end: number;
}

function readMarkup(source: string, start: number): MarkupRead {
  assert(source[start] === '<', 'readMarkup: starts at a <');
  if (source.startsWith('<!--', start)) {
    const close = source.indexOf('-->', start + 4);
    return { token: undefined, end: close === -1 ? source.length : close + 3 };
  }
  const next = source[start + 1] ?? '';
  if (next === '!' || next === '?') {
    const close = source.indexOf('>', start);
    return { token: undefined, end: close === -1 ? source.length : close + 1 };
  }
  if (next === '/') {
    return readClose(source, start);
  }
  if (isNameStart(next)) {
    return readOpen(source, start);
  }
  return { token: { kind: 'text', text: '<' }, end: start + 1 };
}

function readClose(source: string, start: number): MarkupRead {
  const nameStart = start + 2;
  const nameEnd = endOfName(source, nameStart);
  const close = source.indexOf('>', nameEnd);
  if (close === -1) {
    return { token: undefined, end: source.length };
  }
  if (nameEnd === nameStart) {
    return { token: undefined, end: close + 1 };
  }
  return { token: { kind: 'close', name: source.slice(nameStart, nameEnd) }, end: close + 1 };
}

function readOpen(source: string, start: number): MarkupRead {
  const nameStart = start + 1;
  const nameEnd = endOfName(source, nameStart);
  assert(nameEnd > nameStart, 'readOpen: an opening tag has a name');
  const name = source.slice(nameStart, nameEnd);
  const attributes = new Map<string, string>();
  let at = nameEnd;
  while (at < source.length) {
    const character = source[at] ?? '';
    if (character === '>') {
      return { token: { kind: 'open', name, attributes, selfClosing: false }, end: at + 1 };
    }
    if (character === '/' && source[at + 1] === '>') {
      return { token: { kind: 'open', name, attributes, selfClosing: true }, end: at + 2 };
    }
    if (isSpace(character) || character === '/') {
      at += 1;
      continue;
    }
    const attribute = readAttribute(source, at);
    if (attribute === undefined) {
      break;
    }
    assert(attribute.end > at, 'readOpen: every attribute read moves forward');
    const key = attribute.name.toLowerCase();
    if (attributes.size < PREVIEW_TOKEN_LIMITS.attributesMax && !attributes.has(key)) {
      attributes.set(key, attribute.value);
    }
    at = attribute.end;
  }
  return { token: undefined, end: source.length };
}

interface AttributeRead {
  readonly name: string;
  readonly value: string;
  readonly end: number;
}

function readAttribute(source: string, start: number): AttributeRead | undefined {
  let at = start;
  while (at < source.length && !isSpace(source[at] ?? '') && !'=>/'.includes(source[at] ?? '')) {
    at += 1;
  }
  const name = source.slice(start, Math.max(at, start + 1));
  at = Math.max(at, start + 1);
  while (at < source.length && isSpace(source[at] ?? '')) {
    at += 1;
  }
  if (source[at] !== '=') {
    return { name, value: '', end: at };
  }
  at += 1;
  while (at < source.length && isSpace(source[at] ?? '')) {
    at += 1;
  }
  const quote = source[at] ?? '';
  if (quote === '"' || quote === "'") {
    const close = source.indexOf(quote, at + 1);
    if (close === -1) {
      return undefined;
    }
    return { name, value: clipped(decodeEntities(source.slice(at + 1, close))), end: close + 1 };
  }
  if (quote === '{') {
    const close = endOfBraces(source, at);
    if (close === undefined) {
      return undefined;
    }
    return { name, value: '', end: close + 1 };
  }
  const valueStart = at;
  while (at < source.length && !isSpace(source[at] ?? '') && source[at] !== '>') {
    at += 1;
  }
  return { name, value: clipped(decodeEntities(source.slice(valueStart, at))), end: at };
}

function endOfBraces(source: string, start: number): number | undefined {
  assert(source[start] === '{', 'endOfBraces: starts at a {');
  let depth = 0;
  for (let at = start; at < source.length; at += 1) {
    const character = source[at];
    if (character === '{') {
      depth += 1;
      if (depth > PREVIEW_TOKEN_LIMITS.braceDepthMax) {
        return undefined;
      }
    } else if (character === '}') {
      depth -= 1;
      if (depth === 0) {
        return at;
      }
    }
  }
  return undefined;
}

function endOfDropped(source: string, start: number, name: string): number {
  assert(DROPPED_WITH_CONTENTS.has(name), 'endOfDropped: the name is one of the dropped elements, so it is safe in a pattern');
  const closing = new RegExp(`</${name}`, 'ig');
  closing.lastIndex = start;
  const found = closing.exec(source);
  if (found === null) {
    return source.length;
  }
  const end = source.indexOf('>', found.index);
  return end === -1 ? source.length : end + 1;
}

function endOfName(source: string, start: number): number {
  let at = start;
  while (at < source.length && /[A-Za-z0-9:._-]/.test(source[at] ?? '')) {
    at += 1;
  }
  return at;
}

function isNameStart(character: string): boolean {
  return /^[A-Za-z]$/.test(character);
}

function isSpace(character: string): boolean {
  return character === ' ' || character === '\n' || character === '\t' || character === '\r' || character === '\f';
}

function clipped(value: string): string {
  return value.length > PREVIEW_TOKEN_LIMITS.attributeCharsMax ? value.slice(0, PREVIEW_TOKEN_LIMITS.attributeCharsMax) : value;
}

const NAMED_ENTITIES: ReadonlyMap<string, string> = new Map([
  ['amp', '&'],
  ['lt', '<'],
  ['gt', '>'],
  ['quot', '"'],
  ['apos', "'"],
  ['nbsp', ' '],
  ['hellip', '…'],
  ['mdash', '—'],
  ['ndash', '–'],
  ['lsquo', '‘'],
  ['rsquo', '’'],
  ['ldquo', '“'],
  ['rdquo', '”'],
  ['laquo', '«'],
  ['raquo', '»'],
  ['bull', '•'],
  ['middot', '·'],
  ['copy', '©'],
  ['reg', '®'],
  ['trade', '™'],
  ['times', '×'],
  ['divide', '÷'],
  ['deg', '°'],
  ['euro', '€'],
  ['pound', '£'],
  ['yen', '¥'],
  ['cent', '¢'],
  ['sect', '§'],
  ['para', '¶'],
  ['shy', '­'],
  ['zwj', '‍'],
  ['zwnj', '‌'],
]);

const ENTITY = /&(#[0-9]{1,8}|#[xX][0-9a-fA-F]{1,7}|[A-Za-z][A-Za-z0-9]{1,31});/g;
const REPLACEMENT = '�';

export function decodeEntities(text: string): string {
  if (!text.includes('&')) {
    return text;
  }
  return text.replace(ENTITY, (whole: string, body: string) => {
    if (body.startsWith('#')) {
      const hex = body[1] === 'x' || body[1] === 'X';
      const codePoint = Number.parseInt(body.slice(hex ? 2 : 1), hex ? 16 : 10);
      return characterOf(codePoint);
    }
    return NAMED_ENTITIES.get(body) ?? whole;
  });
}

function characterOf(codePoint: number): string {
  if (!Number.isSafeInteger(codePoint)) {
    return REPLACEMENT;
  }
  if (codePoint <= 0 || codePoint > 0x10ffff) {
    return REPLACEMENT;
  }
  if (codePoint >= 0xd800 && codePoint <= 0xdfff) {
    return REPLACEMENT;
  }
  return String.fromCodePoint(codePoint);
}
