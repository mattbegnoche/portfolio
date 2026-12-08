
import React, { useSyncExternalStore } from 'react';
import {
  canvasDragView,
  dropReasonText,
  navigatorDropShown,
  subscribeCanvasDrag,
  type CanvasDragSubject,
  type NavigatorDropShown,
} from '../../editor/canvasDragSession';
import { guideForPlace, type DropFlow, type DropLevel } from '../../editor/canvasDrop';
import type { DropGuide, DropRect } from '../../editor/canvasDrop';
import { useTranslate } from '../../lib/i18n/useTranslate';
import type { Translator } from '../../lib/i18n/localeContext';
import { outlineIcon, type OverlayInfo } from './PreviewOverlays';
import './canvasDrop.css';

const REASON_OFFSET_PX = 14;
const LINE_THICKNESS_PX = 2;

export function CanvasDropOverlay({
  scale,
  overlayInfo,
}: {
  readonly scale: number;
  readonly overlayInfo?: ((path: string) => OverlayInfo | undefined) | undefined;
}) {
  const translate = useTranslate();
  const view = useSyncExternalStore(subscribeCanvasDrag, canvasDragView);
  if (view === undefined) {
    return undefined;
  }
  const refused = view.verdict.kind === 'refused';
  const parentInfo = view.parent?.path === undefined ? undefined : overlayInfo?.(view.parent.path);
  const reason = dropReasonText(view, translate);
  return (
    <div className="canvas-drop" data-testid="canvas-drop" data-verdict={view.verdict.kind}>
      {view.dragged.map((box, index) => (
        <div key={`moving-${index}`} className="canvas-drop-moving" style={boxStyle(box, scale)} />
      ))}
      {view.dragged[0] !== undefined && (
        <div className="canvas-drop-chip" style={chipStyle(view.dragged[0], scale)}>
          {subjectText(view.subject, translate)}
        </div>
      )}
      {view.parent !== undefined && !refused && (
        <div className="canvas-drop-parent" data-kind={parentInfo?.kind ?? 'element'} style={boxStyle(view.parent.box, scale)}>
          <span className={`canvas-drop-tag ${view.parent.box.y * scale < 20 ? 'inside' : ''}`}>
            {parentInfo === undefined ? undefined : outlineIcon(parentInfo)}
            {parentInfo?.label ?? translate('preview.drag.page')}
          </span>
        </div>
      )}
      {view.decision.kind === 'refused' && <div className="canvas-drop-refused" data-testid="canvas-drop-refused" style={boxStyle(view.decision.box, scale)} />}
      {view.guide !== undefined && <Guide guide={view.guide} scale={scale} refused={refused} />}
      {reason !== undefined && (
        <div
          className="canvas-drop-reason"
          role="status"
          data-tone={refused ? 'refused' : 'note'}
          style={{ left: view.pointer.x * scale + REASON_OFFSET_PX, top: view.pointer.y * scale + REASON_OFFSET_PX }}
        >
          {reason}
        </div>
      )}
    </div>
  );
}

export function navigatorDropPaths(shown: NavigatorDropShown | undefined, pathOf: (id: string) => string | undefined): readonly string[] {
  if (shown === undefined) {
    return [];
  }
  const ids = [...(shown.parentId === undefined ? [] : [shown.parentId]), ...shown.neighbours.map((neighbour) => neighbour.id)];
  return ids.flatMap((id) => {
    const path = pathOf(id);
    return path === undefined ? [] : [path];
  });
}

export function NavigatorDropLine({
  rects,
  scale,
  pathOf,
}: {
  readonly rects: Readonly<Record<string, readonly DropRect[] | undefined>>;
  readonly scale: number;
  readonly pathOf: (id: string) => string | undefined;
}) {
  const shown = useSyncExternalStore(subscribeCanvasDrag, navigatorDropShown);
  const canvasDrag = useSyncExternalStore(subscribeCanvasDrag, canvasDragView);
  if (shown === undefined || canvasDrag !== undefined) {
    return undefined;
  }
  const boxOf = (id: string): DropRect | undefined => {
    const path = pathOf(id);
    return path === undefined ? undefined : rects[path]?.[0];
  };
  const children = shown.neighbours.flatMap((neighbour) => {
    const box = boxOf(neighbour.id);
    return box === undefined ? [] : [{ id: neighbour.id, index: neighbour.index, box }];
  });
  const parentBox = shown.parentId === undefined ? undefined : boxOf(shown.parentId);
  const frameBox = parentBox ?? children[0]?.box;
  if (frameBox === undefined) {
    return undefined;
  }
  const level: DropLevel = { id: shown.parentId, box: frameBox, content: frameBox, flow: flowOfSiblings(children), children };
  const guide = guideForPlace([level], { parentId: shown.parentId, index: shown.index });
  return (
    <div className="canvas-drop" data-testid="navigator-drop">
      {parentBox !== undefined && <div className="canvas-drop-parent" style={boxStyle(parentBox, scale)} />}
      {guide !== undefined && <Guide guide={guide} scale={scale} refused={false} />}
    </div>
  );
}

function flowOfSiblings(children: readonly { readonly box: DropRect }[]): DropFlow {
  const [first, second] = children;
  if (first === undefined || second === undefined) {
    return 'column';
  }
  return first.box.y < second.box.y + second.box.h && second.box.y < first.box.y + first.box.h ? 'row' : 'column';
}

function Guide({ guide, scale, refused }: { readonly guide: DropGuide; readonly scale: number; readonly refused: boolean }) {
  const translate = useTranslate();
  switch (guide.kind) {
    case 'line': {
      const horizontal = guide.orientation === 'horizontal';
      const style: React.CSSProperties = horizontal
        ? { left: guide.x * scale, top: guide.y * scale - LINE_THICKNESS_PX / 2, width: guide.length * scale, height: LINE_THICKNESS_PX }
        : { left: guide.x * scale - LINE_THICKNESS_PX / 2, top: guide.y * scale, width: LINE_THICKNESS_PX, height: guide.length * scale };
      return (
        <div
          className="canvas-drop-line"
          data-testid="canvas-drop-line"
          data-orientation={guide.orientation}
          {...(refused ? { 'data-refused': '' } : {})}
          style={style}
        />
      );
    }
    case 'empty':
      return (
        <div className="canvas-drop-empty" data-testid="canvas-drop-empty" style={boxStyle(guide.box, scale)}>
          {translate('preview.drag.dropHere')}
        </div>
      );
    default: {
      const exhaustive: never = guide;
      return exhaustive;
    }
  }
}

function subjectText(subject: CanvasDragSubject, translate: Translator): string {
  switch (subject.kind) {
    case 'element':
      return translate('preview.drag.moving.element');
    case 'component':
      return translate('preview.drag.moving.component');
    case 'loop':
      return translate('preview.drag.moving.loop');
    case 'text':
      return translate('preview.drag.moving.text');
    case 'new':
      return translate('preview.drag.adding', { name: subject.label });
    default: {
      const exhaustive: never = subject;
      return exhaustive;
    }
  }
}

function boxStyle(box: DropRect, scale: number): React.CSSProperties {
  return { left: box.x * scale, top: box.y * scale, width: box.w * scale, height: box.h * scale };
}

function chipStyle(box: DropRect, scale: number): React.CSSProperties {
  return { left: (box.x + box.w / 2) * scale, top: (box.y + box.h / 2) * scale };
}
