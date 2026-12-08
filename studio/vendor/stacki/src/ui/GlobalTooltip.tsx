import { useEffect, useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { assert } from '../../shared/core/assert';
import { tooltipAnchor, tooltipHost, TOOLTIP_DELAY_MS, type TooltipAnchor } from './delayedTooltip';
import FittedTooltip from './FittedTooltip';
import { onLayersChange, openLayerBoxes } from './menuLayer';
import './infoHint.css';

export const TOOLTIP_TEXT_LENGTH_MAX = 1000;

interface ShownTip {
  readonly control: HTMLElement;
  readonly text: string;
  readonly anchor: TooltipAnchor;
}

export default function GlobalTooltip() {
  const id = useId();
  const [tip, setTip] = useState<ShownTip | undefined>(undefined);
  useEffect(() => listenForTips(document, setTip), []);
  useEffect(() => {
    if (tip === undefined) {
      return undefined;
    }
    return describeControl(tip.control, id);
  }, [tip, id]);
  if (tip === undefined) {
    return undefined;
  }
  return createPortal(
    <FittedTooltip className="settings-info-tip global-tip" id={id} role="tooltip" anchor={tip.anchor} control={tip.control}>
      {tip.text}
    </FittedTooltip>,
    tooltipHost(tip.control),
  );
}

export function tipFor(target: EventTarget | undefined): { readonly control: HTMLElement; readonly text: string } | undefined {
  if (target instanceof Element) {
    const control = target.closest<HTMLElement>('[data-tooltip]');
    if (control === null) {
      return undefined;
    }
    const text = (control.dataset['tooltip'] ?? '').trim();
    if (text.length === 0) {
      return undefined;
    }
    const blank = control.parentElement?.closest('[data-tooltip=""]') ?? undefined;
    if (blank !== undefined) {
      return undefined;
    }
    return { control, text: text.slice(0, TOOLTIP_TEXT_LENGTH_MAX) };
  }
  return undefined;
}

function describeControl(control: HTMLElement, id: string): () => void {
  const previous = control.getAttribute('aria-describedby');
  control.setAttribute('aria-describedby', previous === null ? id : `${previous} ${id}`);
  return () => {
    if (previous === null) {
      control.removeAttribute('aria-describedby');
    } else {
      control.setAttribute('aria-describedby', previous);
    }
  };
}

function listenForTips(root: Document, show: (tip: ShownTip | undefined) => void): () => void {
  const view = root.defaultView;
  assert(view !== null, 'GlobalTooltip: the document has a window');
  let timer: ReturnType<typeof setTimeout> | undefined;
  let current: HTMLElement | undefined;
  let watch: MutationObserver | undefined;
  const hide = (): void => {
    clearTimeout(timer);
    timer = undefined;
    watch?.disconnect();
    watch = undefined;
    current = undefined;
    show(undefined);
  };
  const open = (control: HTMLElement, text: string): void => {
    assert(control.isConnected, 'GlobalTooltip: the control is in the document');
    show({ control, text, anchor: tooltipAnchor(control.getBoundingClientRect()) });
  };
  const start = (found: { readonly control: HTMLElement; readonly text: string }, delayMs: number): void => {
    hide();
    current = found.control;
    watch = new view.MutationObserver(() => {
      if (current !== undefined && !current.isConnected) {
        hide();
      }
    });
    watch.observe(root, { childList: true, subtree: true });
    if (delayMs > 0) {
      timer = setTimeout(() => open(found.control, found.text), delayMs);
    } else {
      open(found.control, found.text);
    }
  };
  const over = (event: Event): void => {
    const found = tipFor(event.target ?? undefined);
    if (found === undefined) {
      if (current !== undefined) {
        hide();
      }
      return;
    }
    if (found.control !== current) {
      start(found, TOOLTIP_DELAY_MS);
    }
  };
  const out = (event: MouseEvent): void => {
    if (current === undefined) {
      return;
    }
    if (event.relatedTarget instanceof Node && current.contains(event.relatedTarget)) {
      return;
    }
    hide();
  };
  const focusIn = (event: FocusEvent): void => {
    if (event.target instanceof Element && event.target.matches(':focus-visible')) {
      const found = tipFor(event.target ?? undefined);
      if (found !== undefined) {
        start(found, 0);
      }
    }
  };
  const focusOut = (event: FocusEvent): void => {
    if (current !== undefined && event.target instanceof Node && current.contains(event.target)) {
      hide();
    }
  };
  const key = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') {
      if (current !== undefined) {
        hide();
      }
    }
  };
  let layerCount = openLayerBoxes().length;
  const stopLayers = onLayersChange(() => {
    const now = openLayerBoxes().length;
    if (now > layerCount && current !== undefined) {
      hide();
    }
    layerCount = now;
  });
  root.addEventListener('mouseover', over);
  root.addEventListener('mouseout', out);
  root.addEventListener('focusin', focusIn);
  root.addEventListener('focusout', focusOut);
  root.addEventListener('pointerdown', hide, true);
  root.addEventListener('keydown', key, true);
  view.addEventListener('resize', hide);
  view.addEventListener('blur', hide);
  root.addEventListener('scroll', hide, true);
  return () => {
    hide();
    stopLayers();
    root.removeEventListener('mouseover', over);
    root.removeEventListener('mouseout', out);
    root.removeEventListener('focusin', focusIn);
    root.removeEventListener('focusout', focusOut);
    root.removeEventListener('pointerdown', hide, true);
    root.removeEventListener('keydown', key, true);
    view.removeEventListener('resize', hide);
    view.removeEventListener('blur', hide);
    root.removeEventListener('scroll', hide, true);
  };
}
