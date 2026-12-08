import { assert } from '../../../core/assert';
import { err, ok, type Result } from '../../../core/result';
import { parseSecretHeaders } from '../../safeFetch/fetchHeaders';
import type { SourceHeaderSecret, SourceParamSecret } from '../sourceConfig';
import { REST_SOURCE_LIMITS } from './restLimits';

export const REST_KEY_PLACEMENTS = ['none', 'bearer', 'header', 'query'] as const;
export type RestKeyPlacement = (typeof REST_KEY_PLACEMENTS)[number];

export type RestKey =
  | { readonly kind: 'none' }
  | { readonly kind: 'bearer'; readonly env: string }
  | { readonly kind: 'header'; readonly name: string; readonly env: string }
  | { readonly kind: 'query'; readonly name: string; readonly env: string };

export type KeyProblem = 'header-name' | 'param-name' | 'env-name' | 'env-public' | 'value-empty' | 'value-chars' | 'value-long';

const ENV_NAME = /^[A-Z_][A-Z0-9_]*$/;
const ENV_NAME_CHARS_MAX = 128;
const PARAM_NAME = /^[A-Za-z0-9_.~-]+$/;
const KEY_VALUE = /^[\x20-\x7E]+$/;
const ENV_PREFIX = 'STACKI_API_';

export function parseKeyHeaderName(input: string): Result<string, KeyProblem> {
  const name = input.trim();
  if (name.length === 0 || name.length > REST_SOURCE_LIMITS.keyNameCharsMax) {
    return err('header-name');
  }
  const checked = parseSecretHeaders([{ name, value: 'x' }]);
  return checked.ok ? ok(name) : err('header-name');
}

export function parseKeyParamName(input: string): Result<string, KeyProblem> {
  const name = input.trim();
  if (name.length === 0 || name.length > REST_SOURCE_LIMITS.keyNameCharsMax || !PARAM_NAME.test(name)) {
    return err('param-name');
  }
  return ok(name);
}

export function parseKeyEnvName(input: string): Result<string, KeyProblem> {
  if (input.length === 0 || input.length > ENV_NAME_CHARS_MAX || !ENV_NAME.test(input)) {
    return err('env-name');
  }
  if (input.startsWith('PUBLIC_')) {
    return err('env-public');
  }
  return ok(input);
}

export function parseKeyValue(input: string): Result<string, KeyProblem> {
  const value = input.trim();
  if (value.length === 0) {
    return err('value-empty');
  }
  if (value.length > REST_SOURCE_LIMITS.keyValueCharsMax) {
    return err('value-long');
  }
  if (!KEY_VALUE.test(value)) {
    return err('value-chars');
  }
  return ok(value);
}

export function keyEnvNameFor(collection: string, taken: ReadonlySet<string>): string {
  const stem = `${ENV_PREFIX}${collection
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/[^A-Za-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toUpperCase()
    .slice(0, 64)}`;
  const base = stem === ENV_PREFIX ? `${ENV_PREFIX}KEY` : stem;
  for (let suffix = 1; suffix <= taken.size + 1; suffix += 1) {
    const name = suffix === 1 ? base : `${base}_${suffix}`;
    if (!taken.has(name)) {
      assert(parseKeyEnvName(name).ok, 'A generated key name is a valid, private variable name');
      return name;
    }
  }
  throw new Error('keyEnvNameFor: every candidate name was taken, which a finite set cannot do');
}

export function keyDescriptor(key: RestKey): { readonly headers: readonly SourceHeaderSecret[]; readonly params: readonly SourceParamSecret[] } {
  switch (key.kind) {
    case 'none':
      return { headers: [], params: [] };
    case 'bearer':
      return { headers: [{ name: 'Authorization', env: key.env, scheme: 'bearer' }], params: [] };
    case 'header':
      return { headers: [{ name: key.name, env: key.env, scheme: 'plain' }], params: [] };
    case 'query':
      return { headers: [], params: [{ name: key.name, env: key.env }] };
    default: {
      const exhaustive: never = key;
      return exhaustive;
    }
  }
}

export function keyOfDescriptor(config: { readonly headers: readonly SourceHeaderSecret[]; readonly params: readonly SourceParamSecret[] }): RestKey {
  const [header] = config.headers;
  const [param] = config.params;
  if (header !== undefined && param === undefined && config.headers.length === 1) {
    if (header.scheme === 'bearer' && header.name.toLowerCase() === 'authorization') {
      return { kind: 'bearer', env: header.env };
    }
    return { kind: 'header', name: header.name, env: header.env };
  }
  if (param !== undefined && header === undefined && config.params.length === 1) {
    return { kind: 'query', name: param.name, env: param.env };
  }
  return { kind: 'none' };
}

export function keyEnvOf(key: RestKey): string | undefined {
  return key.kind === 'none' ? undefined : key.env;
}

export function keyRequest(
  key: RestKey,
  value: string,
): {
  readonly header: { readonly name: string; readonly value: string } | undefined;
  readonly param: { readonly name: string; readonly value: string } | undefined;
} {
  assert(key.kind !== 'none', 'keyRequest: only a source with a key sends one');
  assert(value.length > 0, 'keyRequest: a key has a value');
  switch (key.kind) {
    case 'bearer':
      return { header: { name: 'Authorization', value: `Bearer ${value}` }, param: undefined };
    case 'header':
      return { header: { name: key.name, value }, param: undefined };
    case 'query':
      return { header: undefined, param: { name: key.name, value } };
    default: {
      const exhaustive: never = key;
      return exhaustive;
    }
  }
}
