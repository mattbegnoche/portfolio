import { assert } from '../core/assert';

const NAME_CHARS_MAX = 1_024;

export function identifierMentionSource(name: string): string {
  assert(name.length > 0, 'identifierMention: a name is not empty');
  assert(name.length <= NAME_CHARS_MAX, 'identifierMention: a name is bounded');
  return `(?<![\\w$])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w$])`;
}

export function identifierMention(name: string): RegExp {
  return new RegExp(identifierMentionSource(name));
}
