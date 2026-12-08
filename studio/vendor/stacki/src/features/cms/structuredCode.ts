import * as YAML from 'yaml';
import { assert } from '../../../shared/core/assert';
import { err, ok, type Result } from '../../../shared/core/result';
import {
  parseRemoteValue,
  remoteList,
  remoteObject,
  REMOTE_SCHEMA_LIMITS,
  type RemoteSchemaField,
  type RemoteType,
  type RemoteValue,
} from '../../../shared/properties/cmsRemoteSchema';
import type { Translator } from '../../lib/i18n/localeContext';
import { problemsOf } from './remoteValidation';

export type StructuredFormat = 'yaml' | 'json';

export type StructuredRefusal =
  { readonly kind: 'syntax' } | { readonly kind: 'shape'; readonly path: string } | { readonly kind: 'rule'; readonly message: string };

const CODE_CHARS_MAX = REMOTE_SCHEMA_LIMITS.valueCharsMax * 2;
const YAML_OPTIONS = { uniqueKeys: true, version: '1.2', prettyErrors: false } as const;

export function structuredFormatOf(file: string | undefined): StructuredFormat {
  return file !== undefined && file.toLowerCase().endsWith('.json') ? 'json' : 'yaml';
}

export function structuredCodeOf(value: RemoteValue | undefined, type: RemoteType, format: StructuredFormat): string {
  const shown = value ?? (type.kind === 'array' ? [] : {});
  const text = format === 'json' ? `${JSON.stringify(shown, undefined, 2)}\n` : YAML.stringify(shown, { version: '1.2', lineWidth: 0 });
  assert(text.length > 0, 'structuredCodeOf: a value has code');
  return text;
}

export function parseStructuredCode(
  text: string,
  field: RemoteSchemaField,
  format: StructuredFormat,
  translate: Translator,
): Result<RemoteValue | undefined, StructuredRefusal> {
  if (text.trim() === '') {
    return ok(undefined);
  }
  if (text.length > CODE_CHARS_MAX) {
    return err({ kind: 'syntax' });
  }
  let value: RemoteValue | undefined;
  try {
    const read: unknown = format === 'json' ? JSON.parse(text) : YAML.parse(text, YAML_OPTIONS);
    value = parseRemoteValue(read);
  } catch {
    return err({ kind: 'syntax' });
  }
  const mismatch = mismatchOf(value, field.type, field.name, 0);
  if (mismatch !== undefined) {
    return err({ kind: 'shape', path: mismatch });
  }
  const blocking = problemsOf(field, value, translate).find((problem) => problem.level === 'error' && problem.rule !== 'required');
  if (blocking !== undefined) {
    return err({ kind: 'rule', message: blocking.message });
  }
  return ok(value);
}

export function mismatchOf(value: RemoteValue | undefined, type: RemoteType, path: string, depth: number): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  assert(depth <= REMOTE_SCHEMA_LIMITS.valueDepthMax, 'mismatchOf: the walk stays within the value depth bound');
  switch (type.kind) {
    case 'string':
    case 'text':
    case 'url':
    case 'email':
    case 'date':
    case 'datetime':
      if (typeof value !== 'string') {
        return path;
      }
      return type.options.length === 0 || type.options.some((option) => option.value === value) ? undefined : path;
    case 'number':
      return typeof value === 'number' ? undefined : path;
    case 'boolean':
      return typeof value === 'boolean' ? undefined : path;
    case 'slug':
      return typeof value === 'string' || typeof remoteObject(value)?.['current'] === 'string' ? undefined : path;
    case 'reference':
    case 'image':
    case 'file':
      return typeof value === 'string' || remoteObject(value) !== undefined ? undefined : path;
    case 'geopoint':
      return remoteObject(value) === undefined ? path : undefined;
    case 'richText':
      return remoteList(value) === undefined ? path : undefined;
    case 'object': {
      const record = remoteObject(value);
      if (record === undefined) {
        return path;
      }
      for (const [key, inner] of Object.entries(record)) {
        const field = type.fields.find((each) => each.name === key);
        if (field === undefined) {
          return `${path}.${key}`;
        }
        const deeper = mismatchOf(inner, field.type, `${path}.${key}`, depth + 1);
        if (deeper !== undefined) {
          return deeper;
        }
      }
      return undefined;
    }
    case 'array': {
      const items = remoteList(value);
      if (items === undefined) {
        return path;
      }
      for (const [index, item] of items.entries()) {
        const at = `${path}[${index}]`;
        if (type.of.length > 0 && type.of.every((kind) => mismatchOf(item, kind, at, depth + 1) !== undefined)) {
          const first = type.of[0];
          return first === undefined ? at : (mismatchOf(item, first, at, depth + 1) ?? at);
        }
      }
      return undefined;
    }
    default: {
      const exhaustive: never = type;
      return exhaustive;
    }
  }
}
