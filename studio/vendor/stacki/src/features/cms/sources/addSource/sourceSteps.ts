import type { ComponentType } from 'react';
import { assert } from '../../../../../shared/core/assert';
import type { RemoteResult } from '../../../../../shared/properties/cmsRemote';
import type { SourcePlanRequest, SourceStart, SourceStep } from '../../../../../shared/properties/cmsSources/csvSourceContract';
import { GENERATED_SOURCE_KINDS, type GeneratedSourceKind } from '../../../../../shared/properties/cmsSources/sourceKinds';
import type { MessageKey } from '../../../../../shared/properties/i18n/messageRef';

export interface ReadyToReview {
  readonly request: SourcePlanRequest;
  readonly collection: string;
  readonly add: (revision: string) => Promise<RemoteResult<SourceStep>>;
}

export interface KindStepProps {
  readonly projectPath: string;
  readonly start: SourceStart;
  readonly previous: ReadyToReview | undefined;
  readonly onReady: (ready: ReadyToReview) => void;
}

const steps = new Map<GeneratedSourceKind, ComponentType<KindStepProps>>();
const unavailable = new Map<GeneratedSourceKind, () => MessageKey | undefined>();

export function registerSourceStep(kind: GeneratedSourceKind, step: ComponentType<KindStepProps>, whyUnavailable?: () => MessageKey | undefined): void {
  assert(!steps.has(kind), `A source kind registers one step: ${kind}`);
  steps.set(kind, step);
  if (whyUnavailable !== undefined) {
    unavailable.set(kind, whyUnavailable);
  }
}

export function sourceStepUnavailable(kind: GeneratedSourceKind): MessageKey | undefined {
  return unavailable.get(kind)?.();
}

export function sourceStepOf(kind: GeneratedSourceKind): ComponentType<KindStepProps> | undefined {
  return steps.get(kind);
}

export function registeredKinds(): readonly GeneratedSourceKind[] {
  const kinds = GENERATED_SOURCE_KINDS.filter((kind) => steps.has(kind));
  assert(kinds.length === steps.size, 'Every registered step is a generated kind');
  return kinds;
}
