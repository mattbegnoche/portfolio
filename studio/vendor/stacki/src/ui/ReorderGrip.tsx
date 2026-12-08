import { useLayoutEffect, useRef, useState } from 'react';
import { assert } from '../../shared/core/assert';
import { LIMITS } from '../../shared/core/limits';
import { useTranslate } from '../lib/i18n/useTranslate';
import { DragIcon } from './Icons';
import './reorderGrip.css';

export interface ReorderGripProps {
  readonly label: string;
  readonly index: number;
  readonly count: number;
  readonly disabled: boolean;
  readonly className?: string;
  readonly onMove: (source: number, gap: number) => void;
}

export type ReorderKeyStep = { readonly kind: 'move'; readonly gap: number } | { readonly kind: 'drop' } | { readonly kind: 'ignore' };

export function reorderKeyStep(key: string, index: number, count: number): ReorderKeyStep {
  assert(Number.isSafeInteger(index), 'reorderKeyStep: the index is an integer');
  assert(index >= 0, 'reorderKeyStep: the row is one of the list');
  assert(index < count, 'reorderKeyStep: the row is one of the list');
  assert(count <= LIMITS.scanEntriesMax, 'reorderKeyStep: the list is bounded');
  switch (key) {
    case 'ArrowUp':
      return index > 0 ? { kind: 'move', gap: index - 1 } : { kind: 'ignore' };
    case 'ArrowDown':
      return index < count - 1 ? { kind: 'move', gap: index + 2 } : { kind: 'ignore' };
    case 'Home':
      return index > 0 ? { kind: 'move', gap: 0 } : { kind: 'ignore' };
    case 'End':
      return index < count - 1 ? { kind: 'move', gap: count } : { kind: 'ignore' };
    case ' ':
    case 'Enter':
    case 'Escape':
      return { kind: 'drop' };
    default:
      return { kind: 'ignore' };
  }
}

export default function ReorderGrip({ label, index, count, disabled, className = '', onMove }: ReorderGripProps) {
  const translate = useTranslate();
  const [lifted, setLifted] = useState(false);
  const [said, setSaid] = useState('');
  assert(index < count, 'ReorderGrip: the row is one of the list');
  const button = useRef<HTMLButtonElement>(null);
  const moving = useRef(false);
  useLayoutEffect(() => {
    if (moving.current) {
      moving.current = false;
      button.current?.focus();
    }
  }, [index]);
  const position = { name: label, position: index + 1, count };
  return (
    <button
      type="button"
      className={`reorder-grip ${className}${lifted ? ' is-lifted' : ''}`}
      data-drag-through=""
      aria-label={translate('ui.reorder.grip', { name: label })}
      aria-pressed={lifted}
      data-tooltip={translate('ui.reorder.hint')}
      disabled={disabled || count < 2}
      ref={button}
      onBlur={() => {
        if (!moving.current) {
          setLifted(false);
        }
      }}
      onKeyDown={(event) => {
        if (!lifted) {
          if (event.key === ' ' || event.key === 'Enter') {
            event.preventDefault();
            setLifted(true);
            setSaid(translate('ui.reorder.lifted', position));
          }
          return;
        }
        const step = reorderKeyStep(event.key, index, count);
        switch (step.kind) {
          case 'move': {
            event.preventDefault();
            const target = step.gap > index ? step.gap - 1 : step.gap;
            moving.current = true;
            onMove(index, step.gap);
            setSaid(translate('ui.reorder.moved', { name: label, position: target + 1, count }));
            return;
          }
          case 'drop':
            event.preventDefault();
            setLifted(false);
            setSaid(translate('ui.reorder.dropped', position));
            return;
          case 'ignore':
            return;
          default: {
            const exhaustive: never = step;
            return exhaustive;
          }
        }
      }}
    >
      <DragIcon size={12} />
      <span className="reorder-grip-said" aria-live="assertive">
        {said}
      </span>
    </button>
  );
}
