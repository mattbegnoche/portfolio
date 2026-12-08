import { useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { assert } from '../../shared/core/assert';
import { fitTooltip, type TooltipAnchor, type TooltipSide } from './delayedTooltip';
import { layersVersion, onLayersChange, openLayerBoxes, overlapsMenu, placeTip } from './menuLayer';

interface FittedTooltipProps {
  readonly anchor: TooltipAnchor;
  readonly preferred?: TooltipSide;
  readonly className?: string;
  readonly id?: string;
  readonly role?: 'tooltip';
  readonly hidden?: boolean;
  readonly control?: Element | undefined;
  readonly children: ReactNode;
}

export default function FittedTooltip({ anchor, preferred = 'below', className, id, role, hidden, control, children }: FittedTooltipProps) {
  const element = useRef<HTMLDivElement>(null);
  const layers = useSyncExternalStore(onLayersChange, layersVersion, layersVersion);
  useLayoutEffect(() => {
    const node = element.current;
    assert(node !== null, 'FittedTooltip: the tip is mounted');
    const boxes = openLayerBoxes(control);
    const placement = placeTip(anchor, boxes, preferred);
    if (placement.kind === 'suppressed') {
      node.style.display = 'none';
      delete node.dataset['layerTip'];
      return;
    }
    node.style.display = '';
    node.style.left = '0px';
    node.style.top = '0px';
    const box = node.getBoundingClientRect();
    const fit = fitTooltip({
      anchor: placement.anchor,
      preferred: placement.kind === 'beside' ? placement.preferred : preferred,
      tip: { width: box.width, height: box.height },
      viewport: { width: window.innerWidth, height: window.innerHeight },
    });
    const placed = { left: fit.left, top: fit.top, right: fit.left + box.width, bottom: fit.top + box.height };
    if (placement.kind === 'free' && overlapsMenu(placed, boxes)) {
      node.style.display = 'none';
      delete node.dataset['layerTip'];
      return;
    }
    node.style.left = `${fit.left}px`;
    node.style.top = `${fit.top}px`;
    node.style.setProperty('--tip-arrow', `${fit.arrowOffset}px`);
    node.dataset['side'] = fit.side;
    if (boxes.length > 0) {
      node.dataset['layerTip'] = 'true';
    } else {
      delete node.dataset['layerTip'];
    }
    assert(layers >= 0, 'FittedTooltip: the layer version counts up');
  });
  return (
    <div
      ref={element}
      className={className === undefined ? 'rail-tooltip' : `rail-tooltip ${className}`}
      data-fitted="true"
      data-side={preferred}
      id={id}
      role={role}
      aria-hidden={hidden}
    >
      {children}
    </div>
  );
}
