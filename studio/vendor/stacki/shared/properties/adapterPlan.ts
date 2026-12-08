import { assert } from '../core/assert';
import { boolean, list, record, text } from '../core/boundary';
import { ADAPTER_PACKAGES, parseRenderingAdapter, type RenderingAdapter } from './pageRendering';

export const ADAPTER_PLAN_LIMITS = {
  filesMax: 2,
  textCharsMax: 1_000_000,
} as const satisfies Record<string, number>;

export interface AdapterPlanFile {
  readonly file: string;
  readonly before: string;
  readonly after: string;
}

export interface AdapterPlan {
  readonly adapter: RenderingAdapter;
  readonly fromHost: boolean;
  readonly packageName: string;
  readonly files: readonly AdapterPlanFile[];
}

function parsePlanFile(input: unknown): AdapterPlanFile {
  const value = record(input);
  const file = text(value['file']);
  if (file.length === 0 || file.startsWith('/') || file.includes('\\') || file.split('/').includes('..')) {
    throw new Error('Adapter plan: a file is project-relative and /-separated');
  }
  const before = text(value['before']);
  const after = text(value['after']);
  if (before.length > ADAPTER_PLAN_LIMITS.textCharsMax || after.length > ADAPTER_PLAN_LIMITS.textCharsMax) {
    throw new Error('Adapter plan: a file exceeds the review limit');
  }
  if (before === after) {
    throw new Error('Adapter plan: a listed file changes');
  }
  return { file, before, after };
}

export function parseAdapterPlan(input: unknown): AdapterPlan {
  const value = record(input);
  const adapter = parseRenderingAdapter(value['adapter']);
  const packageName = text(value['packageName']);
  if (packageName !== ADAPTER_PACKAGES[adapter].packageName) {
    throw new Error('Adapter plan: the package is the adapter’s own');
  }
  const files = list(parsePlanFile)(value['files']);
  if (files.length === 0 || files.length > ADAPTER_PLAN_LIMITS.filesMax) {
    throw new Error('Adapter plan: one or two files change');
  }
  assert(files.length <= ADAPTER_PLAN_LIMITS.filesMax, 'Adapter plan: bounded files');
  return { adapter, fromHost: boolean(value['fromHost']), packageName, files };
}
