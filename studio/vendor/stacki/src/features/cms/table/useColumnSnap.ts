import { useLayoutEffect, type RefObject } from 'react';
import { assert } from '../../../../shared/core/assert';

export interface ColumnMeasure {
  readonly pinnedEndPx: number;
  readonly widthsPx: readonly number[];
  readonly clientWidthPx: number;
  readonly gutterPx: number;
}

export function snapOffsets(measure: Pick<ColumnMeasure, 'widthsPx'>): readonly number[] {
  const offsets: number[] = [0];
  let start = 0;
  for (const width of measure.widthsPx) {
    assert(width >= 0, 'snapOffsets: a column has no negative width');
    start += width;
    offsets.push(start);
  }
  return offsets;
}

export function endPadPx(measure: ColumnMeasure): number {
  const offsets = snapOffsets(measure);
  const contentPx = measure.pinnedEndPx + (offsets[offsets.length - 1] ?? 0);
  const farthestPx = contentPx - measure.clientWidthPx;
  if (farthestPx <= 0) {
    return 0;
  }
  const landing = offsets.find((offset) => offset >= farthestPx) ?? farthestPx;
  const pad = landing - farthestPx + measure.gutterPx;
  assert(pad >= 0, 'endPadPx: the room is never negative');
  assert(pad <= Math.max(0, ...measure.widthsPx) + measure.gutterPx, 'endPadPx: the room is at most one column');
  return pad;
}

export function revealOffset(measure: ColumnMeasure, scrollPx: number, cell: { readonly start: number; readonly end: number }): number | undefined {
  assert(cell.end >= cell.start, 'revealOffset: a cell ends after it starts');
  const offsets = snapOffsets(measure);
  if (cell.start < scrollPx + measure.pinnedEndPx) {
    return Math.max(0, cell.start - measure.pinnedEndPx);
  }
  if (cell.end > scrollPx + measure.clientWidthPx) {
    const least = cell.end - measure.clientWidthPx;
    return offsets.find((offset) => offset >= least) ?? least;
  }
  return undefined;
}

export function measureColumns(scroller: HTMLElement): ColumnMeasure | undefined {
  const head = scroller.querySelector<HTMLElement>('.cms-table-head');
  if (head === null) {
    return undefined;
  }
  let pinnedEndPx = 0;
  const widthsPx: number[] = [];
  for (const cell of Array.from(head.children)) {
    if (!(cell instanceof HTMLElement) || !cell.matches('.cms-table-lead, .cms-table-cell')) {
      continue;
    }
    if (cell.matches('.cms-table-lead, .cms-table-pinned')) {
      pinnedEndPx += cell.offsetWidth;
    } else {
      widthsPx.push(cell.offsetWidth);
    }
  }
  return { pinnedEndPx, widthsPx, clientWidthPx: scroller.clientWidth, gutterPx: Math.max(0, scroller.offsetWidth - scroller.clientWidth) };
}

export function revealLeft(scroller: HTMLElement, cell: { readonly start: number; readonly end: number }): number | undefined {
  const measure = measureColumns(scroller);
  return measure === undefined ? undefined : revealOffset(measure, Math.abs(scroller.scrollLeft), cell);
}

export function useColumnSnap(scroller: RefObject<HTMLElement>, columns: { readonly pinnedPx: number; readonly layoutKey: string }): void {
  useLayoutEffect(() => {
    const element = scroller.current;
    if (element === null) {
      return undefined;
    }
    const frame = element.parentElement;
    const edges = () => {
      if (frame === null) {
        return;
      }
      const scrolled = Math.abs(element.scrollLeft);
      const room = element.scrollWidth - element.clientWidth - scrolled;
      frame.toggleAttribute('data-scrolled', scrolled > 0.5);
      frame.toggleAttribute('data-more', room > 0.5);
    };
    const measure = () => {
      const columnsNow = measureColumns(element);
      if (columnsNow === undefined) {
        return;
      }
      element.style.setProperty('--cms-table-snap-start', `${columnsNow.pinnedEndPx}px`);
      element.style.setProperty('--cms-table-end-pad', `${endPadPx(columnsNow)}px`);
      edges();
    };
    measure();
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : undefined;
    observer?.observe(element);
    element.addEventListener('scroll', edges, { passive: true });
    return () => {
      observer?.disconnect();
      element.removeEventListener('scroll', edges);
    };
  }, [scroller, columns.pinnedPx, columns.layoutKey]);
}
