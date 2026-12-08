import type { ReactNode } from 'react';
import type { Result } from '../../../../shared/core/result';
import type { AdapterPlan, AdapterPlanFile } from '../../../../shared/properties/adapterPlan';
import type { ProjectRendering, RenderingAdapter, RenderingMode } from '../../../../shared/properties/pageRendering';
import type { Described } from '../../../../shared/properties/i18n/messageRef';

export interface PageRenderingHost {
  readonly project: ProjectRendering;
  readonly set: (mode: RenderingMode) => Promise<Result<void>>;
  readonly planAdapter: ((adapter: RenderingAdapter | undefined) => Promise<Result<AdapterPlan>>) | undefined;
  readonly addAdapter: (adapter: RenderingAdapter) => Promise<Result<void>>;
  readonly adapterUnavailable: Described | undefined;
  readonly drawDiff: (file: AdapterPlanFile) => ReactNode;
}
