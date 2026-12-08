
import type { AttributePlacement } from '../../../shared/engine/intent';
import { readSpreads, type SpreadReading } from '../../editor/spread/spreadFields';
import type { ImportDecl } from '../../../shared/page/pageNode';
import type { InstanceNode } from './canvasPropSites';

export type CanvasSpreadProp =
  | { readonly kind: 'written'; readonly placement: AttributePlacement | undefined }
  | { readonly kind: 'words'; readonly value: string; readonly placement: AttributePlacement | undefined }
  | { readonly kind: 'unknown' };

export interface PageCode {
  readonly frontmatter?: string | undefined;
  readonly imports: readonly ImportDecl[];
}

export function instanceSpreads(instance: InstanceNode, page: PageCode): SpreadReading {
  return readSpreads(instance, () => ({ frontmatter: page.frontmatter ?? '', imports: page.imports }));
}

export function canvasSpreadProp(reading: SpreadReading, prop: string, options: { readonly repeated: boolean }): CanvasSpreadProp {
  const { field, placement } = reading.field(prop);
  switch (field.kind) {
    case 'none':
    case 'overrides':
    case 'adds':
      return { kind: 'written', placement };
    case 'maybe':
      return { kind: 'unknown' };
    case 'filled': {
      const value = field.value;
      const words = value.kind === 'primitive' && !value.varies && typeof value.value === 'string' ? value.value : undefined;
      return words === undefined || options.repeated ? { kind: 'unknown' } : { kind: 'words', value: words, placement };
    }
    default: {
      const exhaustive: never = field;
      return exhaustive;
    }
  }
}
