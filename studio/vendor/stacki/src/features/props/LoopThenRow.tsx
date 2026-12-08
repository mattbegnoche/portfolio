import React from 'react';
import { assert } from '../../../shared/core/assert';
import { readLoopTail, type LoopTailStep } from '../../../shared/page/loopTail';
import { useTranslate } from '../../lib/i18n/useTranslate';
import { CodeInline } from '../../ui/CodeBlock';
import PropTip from '../../ui/PropTip';
import './loopThenRow.css';

type Translate = ReturnType<typeof useTranslate>;

export function LoopThenRow({ tail }: { readonly tail: string | undefined }) {
  const translate = useTranslate();
  const steps = tail === undefined ? undefined : readLoopTail(tail);
  if (steps === undefined) {
    return undefined;
  }
  assert(steps.length > 0, 'A tail the parser kept has at least one step');
  return (
    <div className="props-field loop-settings-row loop-then-row">
      <label>
        <span className="prop-label">{translate('props.map.then')}</span>
        <PropTip text={translate('props.map.tail.tip')} />
      </label>
      <div className="loop-then-steps">
        {steps.map((step, index) => (
          <div key={index} className="loop-then-step">
            <span className="loop-then-text">{loopTailStepText(step, translate)}</span>
            <CodeInline text={step.code.trim()} language="typescript" className="loop-then-code" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function loopTailStepText(step: LoopTailStep, translate: Translate): string {
  switch (step.kind) {
    case 'join':
      return step.text === ' ' ? translate('props.map.tail.joinSpace') : translate('props.map.tail.join', { separator: step.separator });
    case 'filter-boolean':
      return translate('props.map.tail.filter');
    default: {
      const exhaustive: never = step;
      return exhaustive;
    }
  }
}
