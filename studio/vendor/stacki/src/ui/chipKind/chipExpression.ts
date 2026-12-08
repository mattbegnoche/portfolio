
import { assert } from '../../../shared/core/assert';
import { skipString, splitTopLevel } from '../../editor/dataSource';
import { CHIP_KIND_LIMITS, type ChipKind, type ChipValue } from './chipKindTypes';

const EXPRESSION: ChipValue = { kind: 'expression' };

export function kindOfExpression(text: string): ChipValue {
  assert(typeof text === 'string', 'kindOfExpression: text');
  if (text.length > CHIP_KIND_LIMITS.expressionCharsMax) {
    return EXPRESSION;
  }
  const value = kindAt(text, 0);
  assert(value.kind !== 'unknown', 'kindOfExpression: never unknown');
  return value;
}

function kindAt(raw: string, depth: number): ChipValue {
  if (depth > CHIP_KIND_LIMITS.expressionDepthMax) {
    return EXPRESSION;
  }
  const text = bareOf(raw);
  if (text.length === 0) {
    return EXPRESSION;
  }
  const literal = literalKind(text);
  if (literal !== undefined) {
    return literal;
  }
  const skeleton = skeletonOf(text);
  if (skeleton === undefined) {
    return EXPRESSION;
  }
  if (wrapsWhole(skeleton, '(', ')')) {
    return kindAt(text.slice(1, -1), depth + 1);
  }
  if (isFunction(text, skeleton)) {
    return { kind: 'function' };
  }
  const ternary = ternaryParts(text, skeleton);
  if (ternary !== undefined) {
    return sameKind(kindAt(ternary.yes, depth + 1), kindAt(ternary.no, depth + 1));
  }
  const fallback = fallbackParts(text, skeleton);
  if (fallback !== undefined) {
    return sameKind(kindAt(fallback.left, depth + 1), kindAt(fallback.right, depth + 1));
  }
  const operator = operatorKind(text, skeleton);
  if (operator !== undefined) {
    return { kind: operator };
  }
  return callKind(skeleton) ?? EXPRESSION;
}

function bareOf(raw: string): string {
  let text = raw.trim();
  text = text.replace(/^await\s+/, '');
  text = text.replace(/\s+(?:as\s+const|as\s+[A-Za-z_$][\w$.<>[\]\s|,]*|satisfies\s+[A-Za-z_$][\w$.<>[\]\s|,]*)$/, '');
  return text.trim();
}

const NUMBER = /^-?(?:\d[\d_]*(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$|^0x[\da-f]+$|^0b[01]+$|^0o[0-7]+$/i;
const SINGLE_STRING = /^(['"])(?:\\.|(?!\1)[^\\\n])*\1$/;
const TEMPLATE = /^`(?:\\.|[^\\`])*`$/;
const WEB_ADDRESS = /^(?:https?:\/\/|mailto:|tel:)\S+$/;

export function isWebAddress(text: string): boolean {
  return WEB_ADDRESS.test(text);
}

function literalKind(text: string): ChipValue | undefined {
  if (text === 'null' || text === 'undefined') {
    return { kind: 'empty' };
  }
  if (text === 'true' || text === 'false') {
    return { kind: 'boolean' };
  }
  if (NUMBER.test(text)) {
    return { kind: 'number' };
  }
  if (SINGLE_STRING.test(text)) {
    return { kind: WEB_ADDRESS.test(text.slice(1, -1)) ? 'link' : 'text' };
  }
  if (TEMPLATE.test(text)) {
    return { kind: 'text' };
  }
  if (/^new\s+Date\s*\(/.test(text)) {
    return { kind: 'date' };
  }
  const skeleton = skeletonOf(text);
  if (skeleton === undefined) {
    return undefined;
  }
  if (wrapsWhole(skeleton, '[', ']')) {
    return { kind: 'list', count: countOf(text.slice(1, -1)) };
  }
  if (wrapsWhole(skeleton, '{', '}')) {
    return { kind: 'object', count: countOf(text.slice(1, -1)) };
  }
  return undefined;
}

function countOf(inner: string): number | undefined {
  const parts = splitTopLevel(inner)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  if (parts.some((part) => part.startsWith('...'))) {
    return undefined;
  }
  return parts.length;
}

export function skeletonOf(text: string): string | undefined {
  let out = '';
  let depth = 0;
  for (let index = 0; index < text.length; index++) {
    const character = text.charAt(index);
    if (character === '"' || character === "'" || character === '`') {
      const end = Math.min(skipString(text, index), text.length - 1);
      if (end <= index) {
        out += character;
        continue;
      }
      out += depth === 0 ? character + ' '.repeat(Math.max(0, end - index - 1)) + text.charAt(end) : ' '.repeat(end - index + 1);
      index = end;
      continue;
    }
    if ('([{'.includes(character)) {
      out += depth === 0 ? character : ' ';
      depth++;
      continue;
    }
    if (')]}'.includes(character)) {
      depth--;
      if (depth < 0) {
        return undefined;
      }
      out += depth === 0 ? character : ' ';
      continue;
    }
    out += depth === 0 ? character : ' ';
  }
  assert(out.length === text.length, 'skeletonOf: one character for each');
  return depth === 0 ? out : undefined;
}

function wrapsWhole(skeleton: string, open: string, close: string): boolean {
  if (skeleton.startsWith(open)) {
    if (skeleton.endsWith(close)) {
      return skeleton.indexOf(close) === skeleton.length - 1;
    }
  }
  return false;
}

function isFunction(text: string, skeleton: string): boolean {
  if (/^(?:async\s+)?function\b/.test(text)) {
    return true;
  }
  return /^(?:async\s+)?(?:[A-Za-z_$][\w$]*|\(\s*\))\s*=>/.test(skeleton);
}

function ternaryParts(text: string, skeleton: string): { readonly yes: string; readonly no: string } | undefined {
  const question = /\?(?![.?])/.exec(skeleton.replace(/\?\?/g, '  '));
  if (question === null) {
    return undefined;
  }
  const colon = skeleton.indexOf(':', question.index);
  if (colon < 0) {
    return undefined;
  }
  return { yes: text.slice(question.index + 1, colon), no: text.slice(colon + 1) };
}

function fallbackParts(text: string, skeleton: string): { readonly left: string; readonly right: string } | undefined {
  const match = /\|\||\?\?/.exec(skeleton);
  if (match === null) {
    return undefined;
  }
  return { left: text.slice(0, match.index), right: text.slice(match.index + match[0].length) };
}

function sameKind(left: ChipValue, right: ChipValue): ChipValue {
  if (left.kind === right.kind) {
    return { kind: left.kind };
  }
  if (left.kind === 'empty') {
    return { kind: right.kind };
  }
  if (right.kind === 'empty') {
    return { kind: left.kind };
  }
  return EXPRESSION;
}

function operatorKind(text: string, skeleton: string): ChipKind | undefined {
  if (/===|!==|==|!=|<=|>=|<|>|&&|\binstanceof\b|\bin\b/.test(skeleton)) {
    return 'boolean';
  }
  if (/^!/.test(skeleton)) {
    return 'boolean';
  }
  if (/^typeof\b/.test(skeleton)) {
    return 'text';
  }
  if (/[-*/%]/.test(skeleton.replace(/^-/, ''))) {
    return 'number';
  }
  if (skeleton.includes('+')) {
    const parts = text.split('+');
    if (/['"`]/.test(skeleton)) {
      return 'text';
    }
    if (parts.every((part) => NUMBER.test(part.trim()))) {
      return 'number';
    }
  }
  return undefined;
}

const CALL_KINDS: readonly (readonly [RegExp, ChipKind])[] = [
  [/\.length$/, 'number'],
  [/\.(?:map|filter|slice|concat|flat|flatMap|toSorted|toReversed|toSpliced|sort|reverse|split|keys|values|entries)\(\s*\)$/, 'list'],
  [/^(?:Object\.(?:keys|values|entries)|Array\.from|Array\.of|getCollection)\(\s*\)$/, 'list'],
  [
    /\.(?:join|toUpperCase|toLowerCase|trim|trimStart|trimEnd|toString|toFixed|toLocaleString|toLocaleDateString|toLocaleTimeString|toDateString|toISOString|padStart|padEnd|replace|replaceAll|charAt|repeat|substring|normalize)\(\s*\)$/,
    'text',
  ],
  [/^(?:String|JSON\.stringify|encodeURIComponent|encodeURI)\(\s*\)$/, 'text'],
  [/\.(?:includes|some|every|startsWith|endsWith|has)\(\s*\)$/, 'boolean'],
  [/^(?:Boolean|Array\.isArray|Number\.isInteger|Number\.isFinite|isNaN)\(\s*\)$/, 'boolean'],
  [/\.(?:indexOf|lastIndexOf|findIndex|findLastIndex|getTime|getFullYear|getMonth|getDate|getDay|getHours|getMinutes)\(\s*\)$/, 'number'],
  [/^(?:Number|parseInt|parseFloat|Math\.[a-z]+|Date\.now)\(\s*\)$/, 'number'],
  [/^getEntry\(\s*\)$/, 'entry'],
];

function callKind(skeleton: string): ChipValue | undefined {
  const tail = skeleton.trim();
  for (const [pattern, kind] of CALL_KINDS) {
    if (pattern.test(tail)) {
      return { kind };
    }
  }
  return undefined;
}
