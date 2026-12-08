
import { useMemo, type ClipboardEvent, type ReactNode } from 'react';
import { assert } from '../../../shared/core/assert';
import { useTranslate } from '../../lib/i18n/useTranslate';
import { ElementImageIcon } from '../ElementIcons';
import { CornerIcon } from '../Icons';
import { richPreviewOf } from './richPreviewModel';
import { RICH_PREVIEW_LIMITS, type PreviewMark, type PreviewNode } from './richPreviewNodes';
import './richPreview.css';

export { hasRichMarkup, richPreviewOf, plainOf, RICH_PREVIEW_LIMITS } from './richPreviewModel';
export type { PreviewMark, PreviewNode, RichPreviewModel } from './richPreviewModel';

export interface RichPreviewProps {
  readonly source: string;
  readonly className?: string | undefined;
  readonly tip?: 'self' | 'host' | undefined;
}

export default function RichPreview({ source, className, tip = 'self' }: RichPreviewProps) {
  const model = useMemo(() => richPreviewOf(source), [source]);
  return (
    <span
      className={className === undefined ? 'rich-preview' : `rich-preview ${className}`}
      data-tooltip={tip === 'self' ? model.plain : undefined}
      aria-label={model.plain}
      onCopy={copyPlain}
    >
      <PreviewNodes nodes={model.nodes} depth={0} />
    </span>
  );
}

function PreviewNodes({ nodes, depth }: { readonly nodes: readonly PreviewNode[]; readonly depth: number }) {
  assert(depth <= RICH_PREVIEW_LIMITS.depthMax, 'PreviewNodes: drawing stays within the model depth bound');
  return (
    <>
      {nodes.map((node, index) => (
        <PreviewNodeView key={index} node={node} depth={depth} />
      ))}
    </>
  );
}

function PreviewNodeView({ node, depth }: { readonly node: PreviewNode; readonly depth: number }) {
  const translate = useTranslate();
  switch (node.kind) {
    case 'text':
      return <>{node.text}</>;
    case 'mark':
      return markElement(node.mark, <PreviewNodes nodes={node.children} depth={depth + 1} />);
    case 'break':
      return (
        <>
          <span className="rich-preview-break" role="img" aria-label={translate('ui.richPreview.lineBreak')}>
            <CornerIcon size={10} />
          </span>{' '}
        </>
      );
    case 'image':
      return (
        <span className="rich-preview-image" role="img" aria-label={node.alt === '' ? translate('ui.richPreview.image') : node.alt}>
          <ElementImageIcon size={12} />
        </span>
      );
    case 'chip':
      return <span className="rich-preview-chip">{node.name}</span>;
    default: {
      const exhaustive: never = node;
      return exhaustive;
    }
  }
}

function markElement(mark: PreviewMark, children: ReactNode) {
  switch (mark) {
    case 'italic':
      return <em className="rich-preview-italic">{children}</em>;
    case 'bold':
      return <strong className="rich-preview-bold">{children}</strong>;
    case 'underline':
      return <u className="rich-preview-underline">{children}</u>;
    case 'strike':
      return <s className="rich-preview-strike">{children}</s>;
    case 'code':
      return <code className="rich-preview-code">{children}</code>;
    case 'sup':
      return <sup className="rich-preview-sup">{children}</sup>;
    case 'sub':
      return <sub className="rich-preview-sub">{children}</sub>;
    case 'link':
      return <span className="rich-preview-link">{children}</span>;
    default: {
      const exhaustive: never = mark;
      return exhaustive;
    }
  }
}

function copyPlain(event: ClipboardEvent<HTMLSpanElement>): void {
  const selection = window.getSelection();
  if (selection === null) {
    return;
  }
  const words = selection.toString();
  if (words === '') {
    return;
  }
  event.preventDefault();
  event.clipboardData.setData('text/plain', words);
}
