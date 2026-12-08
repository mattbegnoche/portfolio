import { useEffect, useRef, useState, type RefObject } from 'react';
import { assert } from '../../../../../shared/core/assert';
import { BOUNDARY_LIMITS } from '../../../../../shared/core/boundary';
import { AnchoredPanel } from '../AnchoredPanel';
import type { CellFinish } from '../useTableGrid';

const WIDTH_PX_MIN = 320;
const LINES_MIN = 4;

export function LongTextEditor(props: {
  readonly anchor: HTMLElement | undefined;
  readonly initial: string;
  readonly label: string;
  readonly onFinish: (finish: CellFinish) => void;
}) {
  const [text, setText] = useState(props.initial);
  const area = useRef<HTMLTextAreaElement>(null);
  const done = useRef(false);
  const finish = (result: CellFinish) => {
    if (done.current) {
      return;
    }
    done.current = true;
    props.onFinish(result);
  };
  useEffect(() => {
    const element = area.current;
    assert(element !== null, 'LongTextEditor: the text box is drawn');
    element.focus({ preventScroll: true });
    element.setSelectionRange(element.value.length, element.value.length);
  }, []);
  useGrow(area, text);
  return (
    <AnchoredPanel
      anchor={props.anchor}
      placement="over"
      label={props.label}
      className="cms-grid-longtext"
      widthPxMin={WIDTH_PX_MIN}
      onClose={() => finish({ kind: 'save', text, then: 'stay' })}
      onEscape={() => finish({ kind: 'cancel' })}
    >
      <textarea
        ref={area}
        className="cms-grid-longtext-input"
        value={text}
        rows={LINES_MIN}
        maxLength={BOUNDARY_LIMITS.textLengthMax}
        aria-label={props.label}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === 'Enter' && !event.shiftKey && !event.altKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            finish({ kind: 'save', text, then: 'down' });
          } else if (event.key === 'Tab') {
            event.preventDefault();
            finish({ kind: 'save', text, then: event.shiftKey ? 'previous' : 'next' });
          } else if (event.key === 'Escape') {
            event.preventDefault();
            finish({ kind: 'cancel' });
          }
        }}
        onCopy={(event) => event.stopPropagation()}
        onPaste={(event) => event.stopPropagation()}
      />
    </AnchoredPanel>
  );
}

function useGrow(area: RefObject<HTMLTextAreaElement>, text: string): void {
  useEffect(() => {
    const element = area.current;
    if (element === null) {
      return;
    }
    element.style.height = 'auto';
    element.style.height = `${element.scrollHeight}px`;
  }, [area, text]);
}
