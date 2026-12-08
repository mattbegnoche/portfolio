import { assert } from '../../core/assert';
import { count, digest, record, text } from '../../core/boundary';
import type { Digest } from '../../core/brand';
import type { Result } from '../../core/result';
import type { ChangePreview } from '../siteSettings/changePreview';
import { SETTING_TRACE_LIMITS } from './settingTraceLimits';

export type TracePath = readonly string[];

export interface TraceSpan {
  readonly file: string;
  readonly line: number;
  readonly lineLast: number;
}

export const TRACE_HOP_KINDS = ['name', 'import', 'property', 'env'] as const;
export type TraceHopKind = (typeof TRACE_HOP_KINDS)[number];

export interface TraceHop {
  readonly kind: TraceHopKind;
  readonly label: string;
  readonly span: TraceSpan;
}

export const TRACE_REASONS = ['call', 'computed', 'package', 'missing-file', 'missing-name', 'depth', 'cycle', 'too-large', 'unreadable', 'unset'] as const;
export type TraceReason = (typeof TRACE_REASONS)[number];

export type TraceLiteral = string | number | boolean;

export interface LiteralSite {
  readonly file: string;
  readonly revision: Digest;
  readonly start: number;
  readonly end: number;
  readonly original: string;
}

export type TraceValue =
  | { readonly kind: 'literal'; readonly value: TraceLiteral; readonly site: LiteralSite | undefined }
  | { readonly kind: 'data'; readonly summary: string }
  | { readonly kind: 'env'; readonly name: string; readonly set: boolean; readonly masked: boolean; readonly value: string | undefined }
  | { readonly kind: 'unresolved'; readonly reason: TraceReason };

export interface SettingTrace {
  readonly file: string;
  readonly span: TraceSpan | undefined;
  readonly hops: readonly TraceHop[];
  readonly value: TraceValue;
}

export const TRACE_ERROR_CODES = ['needs-permission', 'not-found', 'changed', 'invalid', 'not-literal', 'unreadable', 'filesystem', 'undo-gone'] as const;
export type TraceErrorCode = (typeof TRACE_ERROR_CODES)[number];

export interface TraceError {
  readonly code: TraceErrorCode;
}

export type TraceResult<T> = Result<T, TraceError>;

export interface TraceRequest {
  readonly path: TracePath;
}

export interface LiteralEditRequest {
  readonly site: LiteralSite;
  readonly value: TraceLiteral;
}

export interface LiteralPlan {
  readonly changes: readonly ChangePreview[];
}

export interface LiteralChanged {
  readonly undo: string | undefined;
}

export interface TraceRevertRequest {
  readonly token: string;
  readonly direction: 'undo' | 'redo';
}


const KEY = /^[A-Za-z_$][\w$-]*$/;

export function tracePathSegment(input: unknown): string {
  const value = text(input);
  if (value.length === 0 || value.length > SETTING_TRACE_LIMITS.keyCharsMax) {
    throw new Error('A path segment is a short name');
  }
  if (!KEY.test(value)) {
    throw new Error('A path segment is a property name');
  }
  return value;
}

export function parseTracePath(input: unknown): TracePath {
  if (!Array.isArray(input)) {
    throw new Error('A setting path is a list of names');
  }
  if (input.length === 0 || input.length > SETTING_TRACE_LIMITS.pathSegmentsMax) {
    throw new Error('A setting path has one to a few names');
  }
  const path: readonly string[] = input.map(tracePathSegment);
  assert(path.length > 0, 'A parsed path names a setting');
  return path;
}

export function traceFile(input: unknown): string {
  const value = text(input);
  if (value.length === 0 || value.length > SETTING_TRACE_LIMITS.filePathCharsMax) {
    throw new Error('A file is a short project path');
  }
  if (value.startsWith('/') || value.includes('\\') || value.includes('\0')) {
    throw new Error('A file is a path inside the project');
  }
  if (value.split('/').some((part) => part === '' || part === '.' || part === '..')) {
    throw new Error('A file is a path inside the project');
  }
  return value;
}

export function parseTraceLiteral(input: unknown): TraceLiteral {
  if (typeof input === 'boolean') {
    return input;
  }
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) {
      throw new Error('A number is finite');
    }
    return input;
  }
  const value = text(input);
  if (value.length > SETTING_TRACE_LIMITS.valueCharsMax) {
    throw new Error('A value is too long');
  }
  if (/[\r\n\u2028\u2029]/.test(value)) {
    throw new Error('A value is one line');
  }
  return value;
}

export function parseLiteralSite(input: unknown): LiteralSite {
  const value = record(input);
  const start = count(value['start']);
  const end = count(value['end']);
  if (end <= start) {
    throw new Error('A literal spans at least one character');
  }
  const original = text(value['original']);
  if (original.length !== end - start) {
    throw new Error('A literal is as long as its span');
  }
  if (original.length > SETTING_TRACE_LIMITS.literalCharsMax) {
    throw new Error('A literal is bounded');
  }
  return { file: traceFile(value['file']), revision: digest(value['revision']), start, end, original };
}


export function parseTraceRequest(input: unknown): TraceRequest {
  const value = record(input);
  return { path: parseTracePath(value['path']) };
}

export function parseLiteralEditRequest(input: unknown): LiteralEditRequest {
  const value = record(input);
  return { site: parseLiteralSite(value['site']), value: parseTraceLiteral(value['value']) };
}

export function parseTraceRevertRequest(input: unknown): TraceRevertRequest {
  const value = record(input);
  const token = text(value['token']);
  if (!/^[A-Za-z0-9-]{1,64}$/.test(token)) {
    throw new Error('Unknown undo step');
  }
  const direction = value['direction'];
  if (direction !== 'undo' && direction !== 'redo') {
    throw new Error('An undo step runs back or forward');
  }
  return { token, direction };
}

export function secretLooking(name: string): boolean {
  assert(name.length > 0, 'An environment variable has a name');
  return /SECRET|TOKEN|PASSWORD|PASSWD|PRIVATE|CREDENTIAL|AUTH|API_?KEY|ACCESS_?KEY|_KEY$|^KEY$|SIGNING|SALT|SESSION|COOKIE|DATABASE_URL|DSN|WEBHOOK/i.test(
    name,
  );
}
