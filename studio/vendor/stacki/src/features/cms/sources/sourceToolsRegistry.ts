import type { ComponentType } from 'react';
import { assert } from '../../../../shared/core/assert';
import type { CmsSourceKind } from '../../../../shared/properties/cmsSources/sourceKinds';
import type { RefreshTarget } from './sourceRefresh';

export type SourceTools = ComponentType<{ readonly refresh: RefreshTarget }>;

const kindTools = new Map<CmsSourceKind, SourceTools>();

export function registerSourceTools(kind: CmsSourceKind, tools: SourceTools): void {
  assert(!kindTools.has(kind), `A source kind registers its header controls once: ${kind}`);
  kindTools.set(kind, tools);
}

export function sourceToolsOf(kind: CmsSourceKind): SourceTools | undefined {
  return kindTools.get(kind);
}
