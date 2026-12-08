import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { richBubblePlace, type Bubble, type BubblePosition } from './bubblePlace';
import { useTranslate } from '../lib/i18n/useTranslate';
import type { InlineTool } from './inlineHtmlKeys';
import type { FormatState } from './richTextCommands';
import { RICH_TOOL_SPECS, richToolLabel } from './richToolbarTools';

export type InlineBubblePlace = Bubble;

export const INLINE_TOOL_GROUPS: readonly (readonly InlineTool[])[] = [
  ['bold', 'italic', 'link'],
  ['underline', 'strike', 'code', 'superscript', 'subscript'],
  ['clear'],
];

export function InlineFormatBubble(props: { readonly place: InlineBubblePlace; readonly format: FormatState; readonly onTool: (tool: InlineTool) => void }) {
  const translate = useTranslate();
  const element = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<BubblePosition>();
  useLayoutEffect(() => {
    setPosition(element.current === null ? undefined : richBubblePlace(props.place, element.current));
  }, [props.place]);
  return createPortal(
    <div
      ref={element}
      className={`rich-bubble inline-format-bubble${position?.below === true ? ' below' : ''}`}
      role="toolbar"
      aria-label={translate('ui.htmlToolbar.ariaLabel')}
      style={{ left: position?.left ?? props.place.x, top: position?.top ?? props.place.top - 10, visibility: position === undefined ? 'hidden' : 'visible' }}
      onMouseDown={(event) => event.preventDefault()}
    >
      {INLINE_TOOL_GROUPS.map((group) => (
        <div key={group.join('-')} className="inline-format-group">
          {group.map((tool) => {
            const spec = RICH_TOOL_SPECS[tool];
            const label = translate(richToolLabel(tool, props.format));
            const pressed = spec.pressed(props.format);
            return (
              <button
                key={tool}
                type="button"
                className="html-tool"
                data-tool={tool}
                data-tooltip={spec.keys === '' ? label : `${label}  ${spec.keys}`}
                aria-label={label}
                aria-pressed={pressed}
                onClick={() => props.onTool(tool)}
              >
                {spec.icon}
              </button>
            );
          })}
        </div>
      ))}
    </div>,
    document.body,
  );
}
