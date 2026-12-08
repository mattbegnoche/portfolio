import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';

export function useListDrag(keys: readonly string[], move: (key: string, index: number) => void) {
  const list = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState<string | undefined>(undefined);
  const [over, setOver] = useState<number | undefined>(undefined);
  const start = (event: ReactPointerEvent<HTMLButtonElement>, key: string) => {
    if (event.button !== 0) {
      return;
    }
    event.preventDefault();
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    setDragging(key);
    let place: number | undefined;
    const follow = (moveEvent: PointerEvent) => {
      place = placeAt(list.current ?? undefined, keys, moveEvent.clientY);
      setOver(place);
    };
    const end = (endEvent: PointerEvent) => {
      handle.removeEventListener('pointermove', follow);
      handle.removeEventListener('pointerup', end);
      handle.removeEventListener('pointercancel', end);
      setDragging(undefined);
      setOver(undefined);
      if (endEvent.type === 'pointerup' && place !== undefined) {
        const from = keys.indexOf(key);
        move(key, place > from ? place - 1 : place);
      }
    };
    handle.addEventListener('pointermove', follow);
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  };
  return { list, dragging, over, start };
}

function placeAt(list: HTMLElement | undefined, keys: readonly string[], clientY: number): number {
  if (list === undefined) {
    return 0;
  }
  for (let index = 0; index < keys.length; index++) {
    const row = list.querySelector<HTMLElement>(`[data-field="${CSS.escape(keys[index] ?? '')}"]`);
    if (row !== null) {
      const box = row.getBoundingClientRect();
      if (clientY < box.top + box.height / 2) {
        return index;
      }
    }
  }
  return keys.length;
}
