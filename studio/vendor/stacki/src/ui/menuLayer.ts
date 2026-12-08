import { assert } from '../../shared/core/assert';
import type { TooltipAnchor, TooltipSide } from './delayedTooltip';

export type LayerKind = 'menu' | 'popover';

export interface LayerBox {
  readonly kind: LayerKind;
  readonly rect: Pick<DOMRect, 'left' | 'top' | 'right' | 'bottom'>;
  readonly holdsControl?: boolean | undefined;
}

export type TipPlacement =
  | { readonly kind: 'free'; readonly anchor: TooltipAnchor }
  | { readonly kind: 'beside'; readonly anchor: TooltipAnchor; readonly preferred: TooltipSide }
  | { readonly kind: 'suppressed' };

const LAYERS_MAX = 32;
const ROOT_ATTRIBUTE = 'data-layer-open';

const layers = new Map<HTMLElement, LayerKind>();
const listeners = new Set<() => void>();
let version = 0;

export function registerOpenLayer(element: HTMLElement, kind: LayerKind): () => void {
  layers.set(element, kind);
  assert(layers.size <= LAYERS_MAX, 'menuLayer: open layer bound exceeded');
  changed(element.ownerDocument);
  return () => {
    if (layers.delete(element)) {
      changed(element.ownerDocument);
    }
  };
}

export function onLayersChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function layersVersion(): number {
  return version;
}

export function openLayerBoxes(control?: Element): readonly LayerBox[] {
  const boxes: LayerBox[] = [];
  for (const [element, kind] of layers) {
    if (element.isConnected) {
      const rect = element.getBoundingClientRect();
      boxes.push({
        kind,
        rect: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom },
        holdsControl: control === undefined ? undefined : element.contains(control),
      });
    }
  }
  return boxes;
}

export function placeTip(anchor: TooltipAnchor, boxes: readonly LayerBox[], preferred: TooltipSide = 'below'): TipPlacement {
  if (boxes.length === 0) {
    return { kind: 'free', anchor };
  }
  const x = anchor.left + anchor.width / 2;
  const y = (anchor.top + anchor.bottom) / 2;
  const holding = boxes.filter((box) =>
    box.holdsControl === undefined ? x >= box.rect.left && x <= box.rect.right && y >= box.rect.top && y <= box.rect.bottom : box.holdsControl,
  );
  if (holding.length === 0) {
    return { kind: 'suppressed' };
  }
  const menu = holding.find((box) => box.kind === 'menu');
  if (menu === undefined) {
    return { kind: 'free', anchor };
  }
  const beside: TooltipAnchor = { left: menu.rect.left, width: menu.rect.right - menu.rect.left, top: anchor.top, bottom: anchor.bottom };
  assert(beside.width >= 0, 'A menu has a width');
  return { kind: 'beside', anchor: beside, preferred: preferred === 'left' ? 'left' : 'right' };
}

export function overlapsMenu(tip: Pick<DOMRect, 'left' | 'top' | 'right' | 'bottom'>, boxes: readonly LayerBox[]): boolean {
  return boxes.some(
    (box) => box.kind === 'menu' && tip.left < box.rect.right && tip.right > box.rect.left && tip.top < box.rect.bottom && tip.bottom > box.rect.top,
  );
}

function changed(document: Document): void {
  version += 1;
  const root = document.documentElement;
  if (layers.size > 0) {
    root.setAttribute(ROOT_ATTRIBUTE, '');
  } else {
    root.removeAttribute(ROOT_ATTRIBUTE);
  }
  for (const listener of [...listeners]) {
    listener();
  }
}
