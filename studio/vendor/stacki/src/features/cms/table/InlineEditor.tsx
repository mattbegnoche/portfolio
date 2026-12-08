import { useEffect, useRef, useState } from 'react';
import type { CellFinish } from './useTableGrid';

export function InlineEditor(props: {
  readonly initial: string;
  readonly edit: 'text' | 'number';
  readonly label: string;
  readonly onFinish: (finish: CellFinish) => void;
}) {
  const [text, setText] = useState(props.initial);
  const input = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  const finish = (result: CellFinish) => {
    if (done.current) {
      return;
    }
    done.current = true;
    props.onFinish(result);
  };
  useEffect(() => {
    const element = input.current;
    if (element !== null) {
      element.focus();
      element.setSelectionRange(element.value.length, element.value.length);
    }
  }, []);
  return (
    <input
      ref={input}
      className="cms-table-input"
      value={text}
      aria-label={props.label}
      inputMode={props.edit === 'number' ? 'decimal' : 'text'}
      spellCheck={props.edit === 'text'}
      onChange={(event) => setText(event.target.value)}
      onBlur={() => finish({ kind: 'save', text, then: 'stay' })}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === 'Enter') {
          event.preventDefault();
          finish({ kind: 'save', text, then: event.shiftKey ? 'stay' : 'down' });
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
  );
}
