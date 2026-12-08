
import { assert } from '../../../shared/core/assert';
import { PROP_MODEL_LIMITS, type PropControl } from '../../../shared/properties/propModel';

export function listVariantsOf(controls: readonly PropControl[]): readonly PropControl[] | undefined {
  if (controls.length < 2) {
    return undefined;
  }
  const variants: PropControl[] = [];
  for (const control of controls) {
    if (control.kind === 'group') {
      variants.push(control);
    } else if (control.kind === 'text') {
      if (!variants.some((variant) => variant.kind === 'text')) {
        variants.push({ kind: 'text' });
      }
    } else {
      return undefined;
    }
  }
  if (!variants.some((variant) => variant.kind === 'group')) {
    return undefined;
  }
  if (variants.length < 2) {
    return undefined;
  }
  if (variants.length > PROP_MODEL_LIMITS.listVariantsMax) {
    return undefined;
  }
  assert(variants.length <= controls.length, 'listVariantsOf: kinds never outnumber the parts');
  return variants;
}
