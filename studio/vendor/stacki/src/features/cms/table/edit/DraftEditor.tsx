import { useRef, useState, type ReactNode } from 'react';
import { useTranslate } from '../../../../lib/i18n/useTranslate';
import { AnchoredPanel } from '../AnchoredPanel';
import { FieldSheet } from '../FieldSheet';
import type { DraftFinish } from '../useTableGrid';

const WIDTH_PX_MIN = 380;

export function DraftEditor(props: {
  readonly anchor: HTMLElement | undefined;
  readonly coarse: boolean;
  readonly title: string;
  readonly subtitle: string | undefined;
  readonly initial: unknown;
  readonly render: (value: unknown, onChange: (value: unknown) => void) => ReactNode;
  readonly onFinish: (finish: DraftFinish) => void;
}) {
  const translate = useTranslate();
  const [draft, setDraft] = useState<unknown>(props.initial);
  const latest = useRef<unknown>(props.initial);
  const done = useRef(false);
  const change = (value: unknown) => {
    latest.current = value;
    setDraft(value);
  };
  const finish = (result: DraftFinish) => {
    if (done.current) {
      return;
    }
    done.current = true;
    props.onFinish(result);
  };
  const save = () => finish({ kind: 'save', value: latest.current, then: 'stay' });
  const body = props.render(draft, change);
  if (props.coarse) {
    return (
      <FieldSheet
        title={props.title}
        subtitle={props.subtitle}
        onClose={() => finish({ kind: 'cancel' })}
        footer={(close) => (
          <button
            type="button"
            className="primary"
            onClick={() => {
              save();
              close();
            }}
          >
            {translate('cms.settings.done')}
          </button>
        )}
      >
        {body}
      </FieldSheet>
    );
  }
  return (
    <AnchoredPanel
      anchor={props.anchor}
      placement="over"
      label={props.title}
      className="cms-grid-draft"
      widthPxMin={WIDTH_PX_MIN}
      onClose={save}
      onEscape={() => finish({ kind: 'cancel' })}
    >
      <div
        className="cms-grid-draft-body"
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            save();
          }
        }}
        onCopy={(event) => event.stopPropagation()}
        onPaste={(event) => event.stopPropagation()}
      >
        {body}
      </div>
      <div className="cms-grid-draft-foot">
        <button type="button" className="primary" onClick={save} data-tip={translate('cmsGrid.edit.doneHint')}>
          {translate('cms.settings.done')}
        </button>
      </div>
    </AnchoredPanel>
  );
}
