import { assert } from '../../../shared/core/assert';
import { BOUNDARY_LIMITS } from '../../../shared/core/boundary';
import { err, ok, type Result } from '../../../shared/core/result';
import { parseRemoteValue, remoteList, remoteObject, type RemoteValue } from '../../../shared/properties/cmsRemoteSchema';
import { PORTABLE_TEXT_BLOCKS_MAX } from './portableText';

export function portableTextCode(value: RemoteValue | undefined): string {
  const code = JSON.stringify(value ?? [], undefined, 2);
  assert(code.length > 0, 'A value has code');
  return code;
}

export function parsePortableTextCode(code: string): Result<RemoteValue | undefined, 'invalid'> {
  if (code.trim() === '') {
    return ok(undefined);
  }
  if (code.length > BOUNDARY_LIMITS.textLengthMax) {
    return err('invalid');
  }
  let value: RemoteValue | undefined;
  try {
    const input: unknown = JSON.parse(code);
    value = parseRemoteValue(input);
  } catch {
    return err('invalid');
  }
  const blocks = remoteList(value);
  if (blocks === undefined || blocks.length > PORTABLE_TEXT_BLOCKS_MAX) {
    return err('invalid');
  }
  const typed = blocks.every((block) => typeof remoteObject(block)?.['_type'] === 'string');
  return typed ? ok(blocks.length === 0 ? undefined : value) : err('invalid');
}
