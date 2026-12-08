
import { assert } from './assert';

const PATTERN_SYNTAX = /[\\^$.*+?()[\]{}|]/g;

export function escapeRegExp(text: string): string {
  const escaped = text.replace(PATTERN_SYNTAX, '\\$&');
  assert(escaped.length >= text.length, 'escapeRegExp: escaping only adds characters');
  assert(new RegExp(`^(?:${escaped})$`).test(text), 'escapeRegExp: the pattern matches its own text');
  return escaped;
}
