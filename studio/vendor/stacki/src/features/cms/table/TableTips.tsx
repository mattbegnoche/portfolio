import { useCallback, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { assert } from '../../../../shared/core/assert';
import FittedTooltip from '../../../ui/FittedTooltip';
import { tooltipAnchor, tooltipHost, useDelayedPlacement, type TooltipAnchor } from '../../../ui/delayedTooltip';

const CUT_TEXT = '.cms-table-text, .cms-table-name, .cms-table-heading-label, .cms-table-chip, .cms-grid-view-current';

interface ShownTip {
  readonly anchor: TooltipAnchor;
  readonly text: string;
  readonly host: HTMLElement;
}

export interface TableTips {
  readonly onPointerOver: (event: React.PointerEvent<HTMLElement>) => void;
  readonly onPointerOut: (event: React.PointerEvent<HTMLElement>) => void;
  readonly onFocus: (event: React.FocusEvent<HTMLElement>) => void;
  readonly hide: () => void;
  readonly tip: ReactNode;
}

export function useTableTips(): TableTips {
  const place = useCallback((element: HTMLElement): ShownTip | undefined => {
    const text = tipText(element);
    return text === undefined ? undefined : { anchor: tooltipAnchor(element.getBoundingClientRect()), text, host: tooltipHost(element) };
  }, []);
  const tips = useDelayedPlacement(place);
  const { show, showNow, hide } = tips;
  const onPointerOver = useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      const target = tipTarget(event.target ?? undefined);
      if (target === undefined || event.pointerType === 'touch') {
        return;
      }
      show(target);
    },
    [show],
  );
  const onPointerOut = useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      const target = tipTarget(event.target ?? undefined);
      if (target !== undefined && event.relatedTarget instanceof Node && target.contains(event.relatedTarget)) {
        return;
      }
      hide();
    },
    [hide],
  );
  const onFocus = useCallback(
    (event: React.FocusEvent<HTMLElement>) => {
      if (event.target instanceof HTMLElement && event.target.matches(':focus-visible') && event.target.dataset['tip'] !== undefined) {
        showNow(event.target);
      }
    },
    [showNow],
  );
  const shown = tips.value;
  const tip =
    shown === undefined
      ? undefined
      : createPortal(
          <FittedTooltip anchor={shown.anchor} preferred="below" className="cms-table-tip" role="tooltip">
            {shown.text}
          </FittedTooltip>,
          shown.host,
        );
  return { onPointerOver, onPointerOut, onFocus, hide, tip };
}

export function tipTarget(target: EventTarget | undefined): HTMLElement | undefined {
  if (!(target instanceof Element)) {
    return undefined;
  }
  const named = target.closest<HTMLElement>('[data-tip]');
  if (named !== null) {
    return named;
  }
  const text = target.closest<HTMLElement>(CUT_TEXT);
  return text !== null && isCut(text) ? text : undefined;
}

export function tipText(element: HTMLElement): string | undefined {
  const named = element.dataset['tip'];
  if (named !== undefined) {
    return named.trim() === '' ? undefined : named;
  }
  if (!isCut(element)) {
    return undefined;
  }
  const rich = element.querySelector<HTMLElement>('.rich-preview[aria-label]');
  const source = rich === null ? (element.textContent ?? '') : (rich.getAttribute('aria-label') ?? '');
  const words = source.replace(/\s+/g, ' ').trim();
  assert(words.length <= source.length, 'tipText: the tip never adds words');
  return words === '' ? undefined : words;
}

export function isCut(element: HTMLElement): boolean {
  return element.scrollWidth > element.clientWidth + 0.5 || element.scrollHeight > element.clientHeight + 0.5;
}
