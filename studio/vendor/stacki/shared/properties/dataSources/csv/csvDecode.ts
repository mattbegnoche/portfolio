
import { assert } from '../../../core/assert';
import { err, ok, type Result } from '../../../core/result';
import { CSV_LIMITS } from './csvLimits';
import { csvProblem } from './csvProblems';
import type { CsvProblem } from './csvTypes';

const UTF8_BOM = [0xef, 0xbb, 0xbf] as const;

export function decodeCsvBytes(bytes: Uint8Array): Result<string, CsvProblem> {
  if (bytes.length > CSV_LIMITS.bytesMax) {
    return err(csvProblem('bytes-over-limit', undefined));
  }
  if (startsWithUtf16Mark(bytes)) {
    return err(csvProblem('encoding-utf16', undefined));
  }
  const invalidAt = firstInvalidUtf8Byte(bytes);
  if (invalidAt !== undefined) {
    return err(csvProblem('encoding-invalid', { line: lineOfByte(bytes, invalidAt), field: 1 }));
  }
  const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  assert(text.length <= bytes.length, 'decodeCsvBytes: UTF-8 never decodes to more UTF-16 units than bytes');
  return ok(text);
}

export function hasUtf8Bom(bytes: Uint8Array): boolean {
  return bytes[0] === UTF8_BOM[0] && bytes[1] === UTF8_BOM[1] && bytes[2] === UTF8_BOM[2];
}

function startsWithUtf16Mark(bytes: Uint8Array): boolean {
  const first = bytes[0];
  const second = bytes[1];
  if (first === 0xff) {
    return second === 0xfe;
  }
  if (first === 0xfe) {
    return second === 0xff;
  }
  return false;
}

export function firstInvalidUtf8Byte(bytes: Uint8Array): number | undefined {
  let index = 0;
  for (let passes = 0; index < bytes.length; passes += 1) {
    assert(passes <= bytes.length, 'firstInvalidUtf8Byte: every pass consumes a byte');
    const length = sequenceLength(bytes, index);
    if (length === 0) {
      return index;
    }
    index += length;
  }
  assert(index === bytes.length, 'firstInvalidUtf8Byte: the scan ends exactly at the end');
  return undefined;
}

function sequenceLength(bytes: Uint8Array, index: number): number {
  const lead = bytes[index] ?? 0;
  if (lead < 0x80) {
    return 1;
  }
  if (lead >= 0xc2 && lead <= 0xdf) {
    return continuations(bytes, index, 1, [0x80, 0xbf]);
  }
  if (lead >= 0xe0 && lead <= 0xef) {
    const second = lead === 0xe0 ? ([0xa0, 0xbf] as const) : lead === 0xed ? ([0x80, 0x9f] as const) : ([0x80, 0xbf] as const);
    return continuations(bytes, index, 2, second);
  }
  if (lead >= 0xf0 && lead <= 0xf4) {
    const second = lead === 0xf0 ? ([0x90, 0xbf] as const) : lead === 0xf4 ? ([0x80, 0x8f] as const) : ([0x80, 0xbf] as const);
    return continuations(bytes, index, 3, second);
  }
  return 0;
}

function continuations(bytes: Uint8Array, index: number, count: number, secondRange: readonly [number, number]): number {
  for (let offset = 1; offset <= count; offset += 1) {
    const byte = bytes[index + offset];
    if (byte === undefined) {
      return 0;
    }
    const [low, high] = offset === 1 ? secondRange : [0x80, 0xbf];
    if (byte < low || byte > high) {
      return 0;
    }
  }
  return count + 1;
}

function lineOfByte(bytes: Uint8Array, offset: number): number {
  let line = 1;
  for (let index = 0; index < offset; index += 1) {
    const byte = bytes[index];
    if (byte === 0x0a) {
      line += 1;
    } else if (byte === 0x0d && bytes[index + 1] !== 0x0a) {
      line += 1;
    }
  }
  return line;
}
