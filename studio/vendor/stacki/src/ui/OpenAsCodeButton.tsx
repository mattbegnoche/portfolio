import { useState } from 'react';
import { assert } from '../../shared/core/assert';
import { useTranslate } from '../lib/i18n/useTranslate';
import { CodeBraceButton } from './CodeBraceButton';

export interface OpenAsCodeButtonProps {
  readonly onOpen: () => Promise<void>;
}

export function OpenAsCodeButton({ onOpen }: OpenAsCodeButtonProps) {
  const translate = useTranslate();
  const [busy, setBusy] = useState(false);
  const label = translate('cms.view.openAsCode');
  assert(label.length > 0, 'OpenAsCodeButton: the label is translated');
  return (
    <CodeBraceButton
      className="cms-open-code"
      label={label}
      availability={busy ? 'disabled' : 'enabled'}
      onClick={() => {
        setBusy(true);
        void onOpen().finally(() => setBusy(false));
      }}
    />
  );
}
