import { useCallback, useLayoutEffect, useRef, useState, type RefCallback, type RefObject } from 'react';
import { assert } from '../../shared/core/assert';
import { fitCount } from './richToolbarModel';

export interface ToolbarFit {
  readonly row: RefObject<HTMLFieldSetElement>;
  readonly more: RefCallback<HTMLButtonElement>;
  readonly count: number | undefined;
}

export function useToolbarFit(toolCount: number): ToolbarFit {
  assert(Number.isSafeInteger(toolCount), 'useToolbarFit: a whole number of tools');
  assert(toolCount > 0, 'useToolbarFit: the toolbar has tools');
  const row = useRef<HTMLFieldSetElement>(null);
  const more = useRef<HTMLButtonElement | undefined>(undefined);
  const attachMore = useCallback<RefCallback<HTMLButtonElement>>((element) => {
    more.current = element ?? undefined;
  }, []);
  const [count, setCount] = useState<number | undefined>(undefined);
  useLayoutEffect(() => {
    const element = row.current;
    if (element === null) {
      return undefined;
    }
    const measure = (): void => setCount(measureRow(element, more.current, toolCount));
    measure();
    if (typeof ResizeObserver !== 'function') {
      return undefined;
    }
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [toolCount]);
  return { row, more: attachMore, count };
}

function measureRow(row: HTMLFieldSetElement, more: HTMLButtonElement | undefined, toolCount: number): number | undefined {
  const widthPx = row.clientWidth;
  const toolPx = more?.getBoundingClientRect().width ?? 0;
  if (widthPx > 0) {
    if (toolPx > 0) {
      const gapPx = Number.parseFloat(getComputedStyle(row).columnGap);
      const blockStyle = row.querySelector('.html-block-style');
      const usedPx = blockStyle === null ? 0 : blockStyle.getBoundingClientRect().width;
      return fitCount({ toolCount, toolPx, gapPx: Number.isFinite(gapPx) ? gapPx : 0, roomPx: widthPx - usedPx });
    }
    return undefined;
  }
  return undefined;
}
