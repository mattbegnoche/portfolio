import { useId, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { assert } from '../../shared/core/assert';
import FittedTooltip from './FittedTooltip';
import { tooltipHost, useDelayedTooltip } from './delayedTooltip';
import { markFieldControls, type FieldMarks } from './fieldIssue';
import { WarningTriangleIcon } from './Icons';
import './fieldIssue.css';

export function FieldIssueMark({ marks }: { readonly marks: FieldMarks }) {
  const anchor = useRef<HTMLSpanElement>(null);
  const descriptionId = useId();
  const tip = useDelayedTooltip();
  const { issue } = marks;
  useLayoutEffect(() => {
    const node = anchor.current;
    assert(node !== null, 'FieldIssueMark: the anchor is mounted');
    const field = node.closest('.props-field');
    if (field === null) {
      return undefined;
    }
    return markFieldControls(field, marks, descriptionId);
  });
  return (
    <span ref={anchor} className="field-issue-anchor">
      {issue !== undefined && (
        <>
          {}
          <span id={descriptionId} hidden>
            {issue.message}
          </span>
          <span className="field-issue-mark" aria-hidden="true" data-tip={issue.message} onMouseEnter={tip.show} onMouseLeave={tip.hide}>
            <WarningTriangleIcon size={12} />
          </span>
          {tip.value !== undefined &&
            createPortal(
              <FittedTooltip anchor={tip.value} role="tooltip">
                {issue.message}
              </FittedTooltip>,
              tooltipHost(anchor.current ?? undefined),
            )}
        </>
      )}
    </span>
  );
}
