
import { useCodeAccess } from '../../ui/CodeAccess';
import ExprInput from '../../ui/ExprInput';
import { scopeCompletions } from '../../editor/dataSuggest';
import type { DataContext } from '../../editor/dataScope';
import { useTranslate } from '../../lib/i18n/useTranslate';
import type { ConditionView, ConditionViewDecision } from './conditionViewDecision';
import { CodeBraceButton } from '../../ui/CodeBraceButton';

export function ConditionCodeToggle(props: { readonly decision: ConditionViewDecision; readonly onChoose: (view: ConditionView) => void }) {
  const translate = useTranslate();
  const access = useCodeAccess();
  if (!access) {
    return undefined;
  }
  const { decision } = props;
  const onCode = decision.view === 'code';
  const refused = onCode && decision.visualRefusal !== undefined;
  const title = refused
    ? translate('props.condition.tooComplexBlocked')
    : onCode
      ? translate('props.condition.useControls')
      : translate('props.condition.writeCode');
  return (
    <CodeBraceButton
      label={translate('props.condition.asCode')}
      tip={title}
      pressed={onCode}
      availability={refused ? 'refused' : 'enabled'}
      onClick={() => {
        if (!refused) {
          props.onChoose(onCode ? 'visual' : 'code');
        }
      }}
    />
  );
}

export function ConditionCodeBox(props: {
  readonly code: string;
  readonly seed: string;
  readonly context: DataContext | undefined;
  readonly onChange: (code: string) => void;
}) {
  const translate = useTranslate();
  return (
    <div className="props-cond-field attr-value-field">
      <ExprInput
        value={props.code}
        syncValue={props.seed}
        placeholder={translate('props.binding.exampleCondition')}
        completions={scopeCompletions(props.context ?? {})}
        onChange={props.onChange}
      />
    </div>
  );
}
