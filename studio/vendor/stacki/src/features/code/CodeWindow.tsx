import { useEffect, useRef, useState } from 'react';
import Popup from '../../ui/Popup';
import { popupIsTop } from '../../ui/popupDismiss';
import type React from 'react';
import CodeEditor from '../../ui/CodeEditor';
import type { CodeEditorProps } from '../../ui/CodeEditor';
import { CloseIcon, CodeIcon } from '../../ui/Icons';
import { useWindowRectangle } from '../../ui/useWindowRectangle';
import { WindowResizeHandles } from '../../ui/WindowResizeHandles';
import { useTranslate } from '../../lib/i18n/useTranslate';
import type { CodeSpot } from '../../lib/codeReveal';
import { CodeSpotStepper, openedSpotIndex, stepSpotIndex } from './CodeSpotStepper';

interface CodeWindowProps extends CodeEditorProps {
  readonly title: string;
  readonly onClose: () => void;
  readonly editorKey?: React.Key | undefined;
  readonly overlay?: React.ReactNode;
  readonly revealSpots?: readonly CodeSpot[] | undefined;
}

export function codeWindowPinsHeaders(language: string | undefined): boolean {
  return language === 'css' || language === 'javascript' || language === 'typescript';
}

function useEscapeToClose(surface: React.RefObject<HTMLDivElement>, onClose: () => void): void {
  useEffect(() => {
    const key = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') {
        return;
      }
      if (!popupIsTop(surface.current)) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      onClose();
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [surface, onClose]);
}

function useSpotSteps(props: Pick<CodeWindowProps, 'revealLine' | 'revealLineLast' | 'revealColumn' | 'revealSpots' | 'revealSerial'>) {
  const spots = props.revealSpots !== undefined && props.revealSpots.length > 1 ? props.revealSpots : undefined;
  const [stepped, setStepped] = useState<{ readonly serial: number | undefined; readonly index: number } | undefined>(undefined);
  const opened = spots === undefined ? 0 : openedSpotIndex(spots, props.revealLine, props.revealColumn);
  const index = stepped !== undefined && stepped.serial === props.revealSerial ? stepped.index : opened;
  const spot = spots?.[index];
  return {
    spots,
    index,
    line: spot?.line ?? props.revealLine,
    lineLast: spot === undefined || index === opened ? props.revealLineLast : undefined,
    column: spot?.column ?? props.revealColumn,
    step: (direction: 'previous' | 'next'): void => {
      if (spots !== undefined) {
        setStepped({ serial: props.revealSerial, index: stepSpotIndex(index, spots.length, direction) });
      }
    },
  } as const;
}

export default function CodeWindow(props: CodeWindowProps) {
  const translate = useTranslate();
  const { title, language, indentation, value, onChange, onClose, editorKey, revealSerial, extensions, overlay } = props;
  const reveal = useSpotSteps(props);
  const windowState = useWindowRectangle({ width: 340, height: 220 });
  const { rectangle } = windowState;
  const surface = useRef<HTMLDivElement>(null);
  useEscapeToClose(surface, onClose);
  return (
    <Popup
      ref={surface}
      dismissible={false}
      mode="popover"
      portal={false}
      onClose={onClose}
      className="code-window"
      role="dialog"
      label={title}
      style={{
        left: rectangle.x,
        top: rectangle.y,
        width: rectangle.width,
        height: rectangle.height,
      }}
    >
      <div className="code-window-header" onPointerDown={(event) => windowState.start(event)}>
        <CodeIcon size={13} />
        <span className="code-window-title">{title}</span>
        <span className="type-tag">{language}</span>
        <span style={{ flex: 1 }} />
        {reveal.spots !== undefined && <CodeSpotStepper index={reveal.index} count={reveal.spots.length} onStep={reveal.step} />}
        <button className="ghost" data-tooltip={translate('workspace.code.close')} aria-label={translate('workspace.code.close')} onClick={onClose}>
          <CloseIcon size={12} />
        </button>
      </div>
      <div className="code-window-body">
        <CodeEditor
          key={editorKey}
          language={language}
          indentation={indentation}
          stickyHeaders={codeWindowPinsHeaders(language)}
          value={value}
          onChange={onChange}
          revealLine={reveal.line}
          revealLineLast={reveal.lineLast}
          revealColumn={reveal.column}
          revealSerial={revealSerial}
          extensions={extensions}
        />
        {overlay}
      </div>
      <WindowResizeHandles windowState={windowState} />
    </Popup>
  );
}
