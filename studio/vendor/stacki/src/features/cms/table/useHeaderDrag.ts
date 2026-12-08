import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { assert } from '../../../../shared/core/assert';

const DRAG_SLOP_PX = 4;
const HOLD_MS = 380;
const HOLD_SLOP_PX = 8;
const EDGE_PX = 48;
const EDGE_SPEED_PX_MAX = 18;

export interface HeaderDrag {
  readonly dragging: { readonly key: string; readonly label: string; readonly x: number; readonly y: number } | undefined;
  readonly barX: number | undefined;
  readonly start: (event: ReactPointerEvent<HTMLElement>, column: { readonly key: string; readonly label: string }) => void;
  readonly justDragged: () => boolean;
}

export function useHeaderDrag(
  scroller: RefObject<HTMLDivElement>,
  fields: readonly string[],
  onDrop: (key: string, index: number) => void,
): HeaderDrag {
  const [dragging, setDragging] = useState<HeaderDrag['dragging']>(undefined);
  const [barX, setBarX] = useState<number | undefined>(undefined);
  const dragged = useRef(false);
  const cleanup = useRef<(() => void) | undefined>(undefined);
  useEffect(() => () => cleanup.current?.(), []);
  const start = (event: ReactPointerEvent<HTMLElement>, column: { readonly key: string; readonly label: string }) => {
    if (event.button !== 0 || !fields.includes(column.key)) {
      return;
    }
    const element = event.currentTarget;
    const touch = event.pointerType === 'touch';
    const origin = { x: event.clientX, y: event.clientY };
    let lifted = false;
    let place: number | undefined;
    let pointerX = origin.x;
    let frame = 0;
    let hold: ReturnType<typeof setTimeout> | undefined;
    const lift = () => {
      lifted = true;
      dragged.current = true;
      element.setPointerCapture(event.pointerId);
      setDragging({ key: column.key, label: column.label, x: pointerX, y: origin.y });
    };
    if (touch) {
      hold = setTimeout(lift, HOLD_MS);
    }
    const track = () => {
      const box = scroller.current;
      if (box === null) {
        return;
      }
      const measured = dropPlace(box, fields, pointerX);
      place = measured.place;
      setBarX(measured.barX);
    };
    const scroll = () => {
      frame = 0;
      const box = scroller.current;
      if (box === null || !lifted) {
        return;
      }
      const rect = box.getBoundingClientRect();
      const speed = edgeSpeed(pointerX, rect.left, rect.right);
      if (speed !== 0) {
        box.scrollLeft += speed;
        track();
        frame = requestAnimationFrame(scroll);
      }
    };
    const follow = (moveEvent: PointerEvent) => {
      pointerX = moveEvent.clientX;
      const distance = Math.hypot(moveEvent.clientX - origin.x, moveEvent.clientY - origin.y);
      if (!lifted) {
        if (touch) {
          if (distance > HOLD_SLOP_PX) {
            end();
          }
          return;
        }
        if (distance < DRAG_SLOP_PX) {
          return;
        }
        lift();
      }
      moveEvent.preventDefault();
      setDragging({ key: column.key, label: column.label, x: moveEvent.clientX, y: moveEvent.clientY });
      track();
      if (frame === 0) {
        frame = requestAnimationFrame(scroll);
      }
    };
    const release = () => {
      const was = lifted;
      end();
      if (was && place !== undefined) {
        const from = fields.indexOf(column.key);
        assert(from >= 0, 'useHeaderDrag: the dragged column is a field');
        onDrop(column.key, place > from ? place - 1 : place);
      }
    };
    const end = () => {
      clearTimeout(hold);
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', follow);
      window.removeEventListener('pointerup', release);
      window.removeEventListener('pointercancel', end);
      cleanup.current = undefined;
      setDragging(undefined);
      setBarX(undefined);
      setTimeout(() => {
        dragged.current = false;
      }, 0);
    };
    window.addEventListener('pointermove', follow, { passive: false });
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', end);
    cleanup.current = end;
  };
  return { dragging, barX, start, justDragged: () => dragged.current };
}

export function edgeSpeed(x: number, left: number, right: number): number {
  if (x < left + EDGE_PX) {
    return -Math.ceil(((left + EDGE_PX - x) / EDGE_PX) * EDGE_SPEED_PX_MAX);
  }
  if (x > right - EDGE_PX) {
    return Math.ceil(((x - (right - EDGE_PX)) / EDGE_PX) * EDGE_SPEED_PX_MAX);
  }
  return 0;
}

function dropPlace(scroller: HTMLElement, fields: readonly string[], clientX: number): { readonly place: number; readonly barX: number } {
  const row = scroller.querySelector<HTMLElement>('.cms-table-head');
  const rowLeft = row?.getBoundingClientRect().left ?? 0;
  let last: DOMRect | undefined;
  for (let index = 0; index < fields.length; index++) {
    const cell = row?.querySelector<HTMLElement>(`[data-column="${CSS.escape(fields[index] ?? '')}"]`);
    if (cell === null || cell === undefined) {
      continue;
    }
    const box = cell.getBoundingClientRect();
    last = box;
    if (clientX < box.left + box.width / 2) {
      return { place: index, barX: box.left - rowLeft };
    }
  }
  return { place: fields.length, barX: (last?.right ?? rowLeft) - rowLeft };
}
