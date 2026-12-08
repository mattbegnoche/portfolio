import { assert } from '../../../shared/core/assert';
import type { BuildFreshness } from './useGenerated';

export type BuildStepKind = 'build' | 'building' | 'rebuild';

export interface BuildStep {
  readonly kind: BuildStepKind;
  readonly emphasis: 'primary' | 'plain';
}

export interface BuildStepInput {
  readonly buildable: boolean;
  readonly building: boolean;
  readonly built: BuildFreshness | undefined;
  readonly needed: 'estimate' | 'nothing' | 'exact';
}

export function buildStep(input: BuildStepInput): BuildStep | undefined {
  if (!input.buildable) {
    assert(!input.building, 'A build runs only where one can be made');
    return undefined;
  }
  if (input.building) {
    return { kind: 'building', emphasis: input.built === undefined && input.needed !== 'exact' ? 'primary' : 'plain' };
  }
  if (input.built !== undefined) {
    return { kind: 'rebuild', emphasis: input.built === 'stale' ? 'primary' : 'plain' };
  }
  return { kind: 'build', emphasis: input.needed === 'exact' ? 'plain' : 'primary' };
}
