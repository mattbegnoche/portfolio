import { useEffect, useRef, useState } from 'react';
import type { RemoteValue } from '../../../shared/properties/cmsRemoteSchema';
import { useTranslate } from '../../lib/i18n/useTranslate';
import { reportActionToast } from '../../ui/errorNotices';
import RawCodeView from '../../ui/RawCodeView';
import { parsePortableTextCode, portableTextCode } from './portableTextCode';

export function PortableTextCodeView(props: { readonly value: RemoteValue | undefined; readonly onChange: (value: RemoteValue | undefined) => void }) {
  const translate = useTranslate();
  const code = portableTextCode(props.value);
  const [draft, setDraft] = useState(code);
  const known = useRef(code);
  useEffect(() => {
    if (code !== known.current) {
      known.current = code;
      setDraft(code);
    }
  }, [code]);
  return (
    <div
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget) && !parsePortableTextCode(draft).ok) {
          reportActionToast(translate('cmsRemote.richText.invalidCode'), 'error', []);
        }
      }}
    >
      <RawCodeView
        language="json"
        value={draft}
        onChange={(next) => {
          setDraft(next);
          const parsed = parsePortableTextCode(next);
          if (parsed.ok && portableTextCode(parsed.value) !== known.current) {
            known.current = portableTextCode(parsed.value);
            props.onChange(parsed.value);
          }
        }}
      />
    </div>
  );
}
