import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { assert } from '../../../../shared/core/assert';
import Popup from '../../../ui/Popup';
import { useTableTips } from './TableTips';

export type PanelPlacement = 'below' | 'over';

const EDGE_PX = 8;
const GAP_PX = 4;

export function AnchoredPanel(props: {
  readonly anchor: HTMLElement | undefined;
  readonly placement: PanelPlacement;
  readonly label: string;
  readonly className: string;
  readonly widthPxMin: number;
  readonly onClose: () => void;
  readonly onEscape?: () => void;
  readonly children: ReactNode;
}) {
  const surface = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<CSSProperties | undefined>(undefined);
  const tips = useTableTips();
  const { anchor, placement, widthPxMin } = props;
  useLayoutEffect(() => {
    const element = surface.current;
    if (element === null || anchor === undefined) {
      return undefined;
    }
    const place = () => {
      const next = placeBox(
        anchor.getBoundingClientRect(),
        { width: element.offsetWidth, height: element.offsetHeight },
        { placement, widthPxMin },
        boundsOf(anchor, placement),
      );
      setBox((previous) => (sameBox(previous, next) ? previous : next));
    };
    place();
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(place) : undefined;
    observer?.observe(element);
    return () => observer?.disconnect();
  }, [anchor, placement, widthPxMin]);
  return (
    <Popup
      ref={surface}
      mode="popover"
      anchor={anchor}
      within={placement === 'below' ? anchor : undefined}
      onClose={props.onClose}
      {...(props.onEscape === undefined ? {} : { onEscape: props.onEscape })}
      role="dialog"
      label={props.label}
      className={`cms-grid-panel ${props.className}`}
      style={{ position: 'fixed', ...(box ?? initialBox(anchor, { placement, widthPxMin })) }}
    >
      <div
        className="cms-grid-panel-content"
        onPointerOver={tips.onPointerOver}
        onPointerOut={tips.onPointerOut}
        onPointerDown={tips.hide}
        onFocus={tips.onFocus}
        onBlur={tips.hide}
      >
        {props.children}
      </div>
      {tips.tip}
    </Popup>
  );
}

export interface PanelBounds {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

function boundsOf(anchor: HTMLElement, placement: PanelPlacement): PanelBounds {
  const whole = { left: EDGE_PX, top: EDGE_PX, right: window.innerWidth - EDGE_PX, bottom: window.innerHeight - EDGE_PX };
  const scroller = placement === 'over' ? (anchor.closest<HTMLElement>('.cms-table-scroller') ?? undefined) : undefined;
  if (scroller === undefined) {
    return whole;
  }
  const area = scroller.getBoundingClientRect();
  const head = scroller.querySelector<HTMLElement>('.cms-table-head');
  const top = head === null ? area.top : head.getBoundingClientRect().bottom;
  const bounds = {
    left: Math.max(whole.left, area.left),
    top: Math.max(whole.top, top),
    right: Math.min(whole.right, area.left + scroller.clientWidth),
    bottom: Math.min(whole.bottom, area.top + scroller.clientHeight),
  };
  if (bounds.right <= bounds.left || bounds.bottom <= bounds.top) {
    return whole;
  }
  return bounds;
}

function sameBox(previous: CSSProperties | undefined, next: CSSProperties): boolean {
  if (previous === undefined) {
    return false;
  }
  const keys = ['left', 'top', 'minWidth', 'maxWidth', 'maxHeight'] as const;
  return keys.every((key) => previous[key] === next[key]);
}

function initialBox(anchor: HTMLElement | undefined, how: { readonly placement: PanelPlacement; readonly widthPxMin: number }): CSSProperties {
  if (anchor === undefined) {
    return { left: EDGE_PX, top: EDGE_PX, minWidth: Math.min(how.widthPxMin, window.innerWidth - EDGE_PX * 2) };
  }
  const rect = anchor.getBoundingClientRect();
  return {
    left: rect.left,
    top: how.placement === 'over' ? rect.top : rect.bottom + GAP_PX,
    minWidth: Math.min(Math.max(how.widthPxMin, how.placement === 'over' ? rect.width : 0), window.innerWidth - EDGE_PX * 2),
  };
}

export function placeBox(
  anchor: Pick<DOMRect, 'left' | 'top' | 'bottom' | 'width'>,
  panel: Pick<DOMRect, 'width' | 'height'>,
  how: { readonly placement: PanelPlacement; readonly widthPxMin: number },
  bounds: PanelBounds,
): CSSProperties {
  assert(bounds.right >= bounds.left, 'placeBox: the bounds have a width');
  assert(bounds.bottom >= bounds.top, 'placeBox: the bounds have a height');
  const roomWidth = bounds.right - bounds.left;
  const roomHeight = bounds.bottom - bounds.top;
  const widthMin = Math.min(Math.max(how.widthPxMin, how.placement === 'over' ? anchor.width : 0), roomWidth);
  const width = Math.min(Math.max(panel.width, widthMin), roomWidth);
  const left = Math.min(Math.max(anchor.left, bounds.left), bounds.right - width);
  const downTop = how.placement === 'over' ? anchor.top : anchor.bottom + GAP_PX;
  const upBottom = how.placement === 'over' ? anchor.bottom : anchor.top - GAP_PX;
  const height = Math.min(panel.height, roomHeight);
  const fitsDown = downTop + height <= bounds.bottom;
  const fitsUp = upBottom - height >= bounds.top;
  const down = fitsDown || (!fitsUp && bounds.bottom - downTop >= upBottom - bounds.top);
  const top = down ? Math.max(bounds.top, Math.min(downTop, bounds.bottom - height)) : Math.max(bounds.top, upBottom - height);
  assert(left >= bounds.left - 0.5, 'placeBox: the panel starts inside its bounds');
  assert(top >= bounds.top - 0.5, 'placeBox: the panel sits below the top of its bounds');
  return {
    left,
    top,
    minWidth: widthMin,
    maxWidth: roomWidth,
    maxHeight: Math.max(bounds.bottom - top, Math.min(120, roomHeight)),
  };
}
