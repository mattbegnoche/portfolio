import { assert } from '../../core/assert';
import type { Brand } from '../../core/brand';
import { err, ok, type Result } from '../../core/result';

export const CLAUDE_API_KEY_LIMITS = {
  charsMin: 24,
  charsMax: 256,
} as const satisfies Record<string, number>;

export const CLAUDE_API_KEY_PREFIX = 'sk-ant-';

const REFUSED_PREFIXES: readonly string[] = ['sk-ant-oat', 'sk-ant-admin'];

const KEY_SHAPE = /^sk-ant-[A-Za-z0-9_-]+$/;

export type ClaudeApiKey = Brand<string, 'ClaudeApiKey'>;

export const CLAUDE_API_KEY_REFUSALS = ['empty', 'length', 'shape'] as const;
export type ClaudeApiKeyRefusal = (typeof CLAUDE_API_KEY_REFUSALS)[number];

export function parseClaudeApiKey(input: unknown): Result<ClaudeApiKey, ClaudeApiKeyRefusal> {
  if (typeof input !== 'string') {
    return err('shape');
  }
  if (input.length > CLAUDE_API_KEY_LIMITS.charsMax + 64) {
    return err('length');
  }
  const trimmed = input.trim();
  if (trimmed === '') {
    return err('empty');
  }
  if (trimmed.length < CLAUDE_API_KEY_LIMITS.charsMin || trimmed.length > CLAUDE_API_KEY_LIMITS.charsMax) {
    return err('length');
  }
  if (!KEY_SHAPE.test(trimmed)) {
    return err('shape');
  }
  if (REFUSED_PREFIXES.some((prefix) => trimmed.startsWith(prefix))) {
    return err('shape');
  }
  assert(trimmed.startsWith(CLAUDE_API_KEY_PREFIX), 'parseClaudeApiKey: an accepted key has the prefix');
  assert(trimmed.length <= CLAUDE_API_KEY_LIMITS.charsMax, 'parseClaudeApiKey: an accepted key is within its bound');
  return ok(trimmed as ClaudeApiKey);
}

export function withoutClaudeApiKeys(value: string): string {
  return value.replace(/sk-ant-[A-Za-z0-9_-]{6,}/g, '[key]');
}
