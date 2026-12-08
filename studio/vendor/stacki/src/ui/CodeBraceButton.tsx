import type { MouseEvent } from 'react';
import { assert } from '../../shared/core/assert';
import { BracesIcon } from './Icons';

export const CODE_BRACE_ICON_PX = 12;

export const CODE_BRACE_BOX_CLASS = 'prop-expr-toggle';

export type CodeBraceAvailability = 'enabled' | 'refused' | 'disabled';

export interface CodeBraceButtonProps {
  readonly label: string;
  readonly tip?: string | undefined;
  readonly pressed?: boolean | undefined;
  readonly availability?: CodeBraceAvailability | undefined;
  readonly className?: string | undefined;
  readonly marker?: `data-${string}` | undefined;
  readonly onMouseDown?: ((event: MouseEvent<HTMLButtonElement>) => void) | undefined;
  readonly onClick: (event: MouseEvent<HTMLButtonElement>) => void;
}

export function CodeBraceButton(props: CodeBraceButtonProps) {
  const { label, tip, pressed, availability = 'enabled', className, marker, onMouseDown, onClick } = props;
  assert(label.trim().length > 0, 'CodeBraceButton: the label is not empty');
  assert(tip === undefined || tip.trim().length > 0, 'CodeBraceButton: a given tip is not empty');
  const classes = [CODE_BRACE_BOX_CLASS, ...(pressed === true ? ['on'] : []), ...(className === undefined ? [] : [className])];
  const markerAttribute = marker === undefined ? {} : { [marker]: '' };
  return (
    <button
      type="button"
      className={classes.join(' ')}
      data-tooltip={tip ?? label}
      aria-label={label}
      aria-pressed={pressed}
      aria-disabled={availability === 'refused'}
      disabled={availability === 'disabled'}
      {...markerAttribute}
      onMouseDown={onMouseDown}
      onClick={onClick}
    >
      <BracesIcon size={CODE_BRACE_ICON_PX} />
    </button>
  );
}

export function CodeBraceMark({ className }: { readonly className?: string | undefined }) {
  const classes = [CODE_BRACE_BOX_CLASS, ...(className === undefined ? [] : [className])];
  return (
    <span className={classes.join(' ')} aria-hidden="true">
      <BracesIcon size={CODE_BRACE_ICON_PX} />
    </span>
  );
}
