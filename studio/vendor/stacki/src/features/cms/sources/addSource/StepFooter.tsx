import { createContext, useContext } from 'react';
import { useTranslate } from '../../../../lib/i18n/useTranslate';

export interface StepPrimary {
  readonly label: string;
  readonly disabled: boolean;
  readonly onClick: () => void;
}

export const StepCancelContext = createContext<(() => void) | undefined>(undefined);

export function StepFooter(props: { readonly primary: StepPrimary }) {
  const translate = useTranslate();
  const cancel = useContext(StepCancelContext);
  return (
    <div className="modal-footer">
      {cancel !== undefined && (
        <button type="button" onClick={cancel}>
          {translate('ui.cancel')}
        </button>
      )}
      <button type="button" className="primary" disabled={props.primary.disabled} onClick={props.primary.onClick}>
        {props.primary.label}
      </button>
    </div>
  );
}
