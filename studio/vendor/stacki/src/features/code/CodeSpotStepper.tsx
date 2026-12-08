import { assert } from '../../../shared/core/assert';
import type { CodeSpot } from '../../lib/codeReveal';
import { useTranslate } from '../../lib/i18n/useTranslate';
import { ChevronDownIcon, ChevronUpIcon } from '../../ui/Icons';
import TipAnchor from '../../ui/TipAnchor';

export function stepSpotIndex(index: number, count: number, step: 'previous' | 'next'): number {
  assert(count > 0, 'stepSpotIndex: there is a place to step to');
  assert(index >= 0, 'stepSpotIndex: the current place is not before the first');
  assert(index < count, 'stepSpotIndex: the current place is not past the last');
  const next = step === 'next' ? (index + 1) % count : (index - 1 + count) % count;
  assert(next < count, 'stepSpotIndex: the next place is one of them');
  return next;
}

export function openedSpotIndex(spots: readonly CodeSpot[], line: number | undefined, column: number | undefined): number {
  const index = spots.findIndex((spot) => spot.line === line && (column === undefined || spot.column === column));
  return Math.max(0, index);
}

export function CodeSpotStepper({
  index,
  count,
  onStep,
}: {
  readonly index: number;
  readonly count: number;
  readonly onStep: (step: 'previous' | 'next') => void;
}) {
  const translate = useTranslate();
  assert(count > 1, 'CodeSpotStepper: shown only for several places');
  return (
    <span className="code-window-spots" data-code-spots="" onPointerDown={(event) => event.stopPropagation()}>
      <span className="code-window-spots-position" aria-live="polite">
        {translate('workspace.code.placePosition', { index: index + 1, count })}
      </span>
      <TipAnchor text={translate('workspace.code.placePrevious')}>
        <button type="button" className="ghost" aria-label={translate('workspace.code.placePrevious')} data-step="previous" onClick={() => onStep('previous')}>
          <ChevronUpIcon size={12} />
        </button>
      </TipAnchor>
      <TipAnchor text={translate('workspace.code.placeNext')}>
        <button type="button" className="ghost" aria-label={translate('workspace.code.placeNext')} data-step="next" onClick={() => onStep('next')}>
          <ChevronDownIcon size={12} />
        </button>
      </TipAnchor>
    </span>
  );
}
