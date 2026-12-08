import { useCallback, useMemo, useRef, type CSSProperties } from 'react';
import { useTranslate } from '../lib/i18n/useTranslate';

export const HTML_PREVIEW_LIMITS = {
  heightPxMin: 28,
} as const;

export function RichHtmlPreview(props: {
  readonly html: string;
  readonly style: CSSProperties;
  readonly onEdit: () => void;
  readonly onHeight: (heightPx: number) => void;
}) {
  const translate = useTranslate();
  const document = useMemo(() => previewDocument(props.html), [props.html]);
  const frame = useRef<HTMLIFrameElement>(null);
  const { onHeight } = props;
  const measure = useCallback(() => {
    const body = frame.current?.contentDocument?.body ?? undefined;
    if (body !== undefined) {
      onHeight(Math.max(HTML_PREVIEW_LIMITS.heightPxMin, body.offsetHeight));
    }
  }, [onHeight]);
  return (
    <button
      type="button"
      className="rich-html-preview"
      style={props.style}
      aria-label={translate('ui.richHtml.edit')}
      data-tooltip={translate('ui.richHtml.edit')}
      onMouseDown={(event) => {
        event.preventDefault();
        props.onEdit();
      }}
    >
      <iframe ref={frame} title={translate('ui.richHtml.preview')} sandbox="allow-same-origin" srcDoc={document} tabIndex={-1} onLoad={measure} />
    </button>
  );
}

export function previewDocument(html: string): string {
  const style =
    'html{color-scheme:dark}body{margin:0;padding:10px 14px;font:14px/1.5 system-ui,sans-serif;color:#e6e6e6;overflow-wrap:anywhere}body>:first-child{margin-top:0}body>:last-child{margin-bottom:0}img{max-width:100%}';
  return `<!doctype html><meta charset="utf-8"><style>${style}</style>${html}`;
}
