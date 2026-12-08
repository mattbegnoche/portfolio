import TipAnchor from '../../ui/TipAnchor';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { assert } from '../../../shared/core/assert';
import type { ScanComponent } from '../../../shared/properties/projectScan';
import { fitSnapshot } from '../../../shared/properties/previewSnapshot';
import { tileView, type TileUnavailable } from '../../../shared/properties/previewTile';
import { useTranslate } from '../../lib/i18n/useTranslate';
import { reportErrorToast } from '../../ui/errorNotices';
import type { Translator } from '../../lib/i18n/localeContext';
import { ORIGIN_TOKEN, type PreviewSnapshotStore } from './previewSnapshotStore';
import { hasAnsweredFrame, setLiveSlot, tileId, useTileState } from './previewTiles';
import { parseComponentPreviewGesture, type ComponentPreviewGesture } from './paletteModel';
import type { HeldSnapshot } from './snapshotPersistence';
import { STILL_PAGE_FRAME } from '../../../shared/properties/canvasScrollbar';


export interface InsertPreviewSource {
  readonly component: ScanComponent | undefined;
  readonly devURL: string | undefined;
  readonly store: PreviewSnapshotStore | undefined;
  readonly projectKey: string | undefined;
}

const LIVE_VIEWPORT_HEIGHT = 800;

const shownTiles = new Set<string>();

export function InsertPreviewSurface({
  source,
  icon,
  onGesture,
}: {
  readonly source: InsertPreviewSource;
  readonly icon: ReactNode;
  readonly onGesture?: ((gesture: ComponentPreviewGesture) => void) | undefined;
}) {
  const { component, store, devURL, projectKey } = source;
  const id = component === undefined ? undefined : tileId(component);
  const state = useTileState(store, id);
  if (component === undefined) {
    return (
      <div className="insert-surface insert-surface-card">
        <PreviewNote icon={icon} reason={{ kind: 'no-file' }} onRetry={undefined} />
      </div>
    );
  }
  assert(id !== undefined, 'A tile with a component has an id');
  const held = store?.snapshot(id);
  if (devURL === undefined && held === undefined) {
    return (
      <div className="insert-surface insert-surface-card">
        <PreviewNote icon={icon} reason={{ kind: 'no-server' }} onRetry={undefined} />
      </div>
    );
  }
  const note =
    state.kind === 'unavailable' ? (
      <PreviewNote
        icon={icon}
        reason={state.reason}
        onRetry={store === undefined || state.reason.kind === 'head-only' ? undefined : () => store.retry(id)}
      />
    ) : undefined;
  return (
    <div className="insert-surface insert-surface-card">
      <TileStage
        id={id}
        held={held}
        store={store}
        devURL={devURL}
        name={component.name}
        projectKey={projectKey}
        ready={tileView(state) === 'picture'}
        painted={note === undefined}
        onGesture={onGesture}
      />
      {note}
    </div>
  );
}

function TileStage({
  id,
  held,
  store,
  devURL,
  name,
  projectKey,
  ready,
  painted,
  onGesture,
}: {
  readonly id: string;
  readonly held: HeldSnapshot | undefined;
  readonly store: PreviewSnapshotStore | undefined;
  readonly devURL: string | undefined;
  readonly name: string;
  readonly projectKey: string | undefined;
  readonly ready: boolean;
  readonly painted: boolean;
  readonly onGesture: ((gesture: ComponentPreviewGesture) => void) | undefined;
}) {
  const translate = useTranslate();
  const ref = useRef<HTMLDivElement>(null);
  const slot = useRef<HTMLDivElement>(null);
  const size = useElementSize(ref);
  const [loaded, setLoaded] = useState(false);
  const [fades] = useState(() => !shownTiles.has(id));
  useLayoutEffect(() => {
    const element = slot.current;
    if (projectKey === undefined || element === null) {
      return;
    }
    setLiveSlot(projectKey, id, element);
    return () => setLiveSlot(projectKey, id, undefined);
  }, [projectKey, id]);
  useLiveGestures(slot, onGesture);
  const answered = ready && projectKey !== undefined && hasAnsweredFrame(projectKey, id);
  const still = !answered && held !== undefined && (devURL === undefined || store?.fellBack(id) === true || shownTiles.has(id));
  const placement = still ? held : (store?.placement(id) ?? held);
  const box = placement?.box;
  const fill = placement?.paint.fill ?? store?.commonFill();
  const fit = size === undefined || box === undefined ? undefined : fitSnapshot(box, size);
  const origin = devURL === undefined ? '' : new URL(devURL).origin;
  const scheme = placement?.paint.scheme ?? 'normal';
  const placed =
    fit === undefined || box === undefined
      ? { width: 1200, height: LIVE_VIEWPORT_HEIGHT, transform: 'none', colorScheme: scheme }
      : {
          width: 1200,
          height: Math.max(LIVE_VIEWPORT_HEIGHT, Math.ceil(box.top + box.height)),
          transform: `translate(${-box.left * fit.scale}px, ${-box.top * fit.scale}px) scale(${fit.scale})`,
          colorScheme: scheme,
        };
  const live = answered && fit !== undefined;
  useEffect(() => {
    if (live) {
      shownTiles.add(id);
    }
  }, [live, id]);
  const clip =
    fit === undefined || box === undefined
      ? { left: 0, top: 0, width: '100%', height: '100%' }
      : { left: fit.x, top: fit.y, width: box.width * fit.scale, height: box.height * fit.scale };
  return (
    <div
      ref={ref}
      className="insert-snapshot"
      data-loaded={loaded}
      data-live={live}
      data-fade={fades}
      style={!painted || fill === undefined || fill === 'transparent' ? undefined : { background: fill }}
    >
      <div className="insert-snapshot-clip" style={clip}>
        {still && held !== undefined && fit !== undefined && (
          <iframe
            className="insert-snapshot-frame"
            title={`${name} preview`}
            tabIndex={-1}
            aria-hidden
            sandbox="allow-same-origin"
            {...STILL_PAGE_FRAME}
            srcDoc={held.html.split(ORIGIN_TOKEN).join(origin)}
            style={placed}
            onLoad={() => setLoaded(true)}
          />
        )}
        <div ref={slot} className="insert-live" style={placed} />
      </div>
      {!live && !still && <div className="insert-pending" role="status" aria-label={translate('palette.preview.loading')} />}
    </div>
  );
}

function useLiveGestures(slot: RefObject<HTMLElement>, onGesture: ((gesture: ComponentPreviewGesture) => void) | undefined): void {
  useEffect(() => {
    if (onGesture === undefined) {
      return;
    }
    const receive = (event: MessageEvent<unknown>): void => {
      const frame = slot.current?.querySelector('iframe');
      if (frame === undefined || frame === null || event.source !== frame.contentWindow) {
        return;
      }
      const gesture = parseComponentPreviewGesture(event.data);
      if (gesture !== undefined) {
        onGesture(gesture);
      }
    };
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [slot, onGesture]);
}

function useElementSize(ref: RefObject<HTMLElement>): { readonly width: number; readonly height: number } | undefined {
  const [size, setSize] = useState<{ readonly width: number; readonly height: number } | undefined>(undefined);
  useLayoutEffect(() => {
    const element = ref.current;
    if (element === null) {
      return;
    }
    const measure = (width: number, height: number): void => {
      if (width > 0 && height > 0) {
        setSize((current) => (current !== undefined && current.width === width && current.height === height ? current : { width, height }));
      }
    };
    measure(element.clientWidth, element.clientHeight);
    if (typeof ResizeObserver === 'undefined') {
      return;
    }
    const observer = new ResizeObserver((entries) => {
      const rect = entries.at(-1)?.contentRect;
      measure(rect?.width ?? element.clientWidth, rect?.height || (rect === undefined ? element.clientHeight : Math.round(rect.width * 0.625)));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return size;
}

export function unavailableText(reason: TileUnavailable, translate: Translator): string {
  switch (reason.kind) {
    case 'no-server':
      return translate('palette.preview.noServer');
    case 'no-file':
      return translate('palette.preview.noFile');
    case 'needs-props':
      return translate('palette.preview.needsProps', { names: reason.names.join(', ') });
    case 'threw':
      return translate('palette.preview.threw', { message: reason.message });
    case 'client-only':
      return translate('palette.preview.clientOnly');
    case 'rendered-nothing':
      return translate('palette.preview.rendered');
    case 'head-only':
      return translate('palette.preview.headOnly');
    case 'timeout':
      return translate('palette.preview.timeout');
    case 'too-large':
      return translate('palette.preview.tooLarge');
    default: {
      const exhaustive: never = reason;
      return exhaustive;
    }
  }
}

export function noteText(reason: TileUnavailable, explained: string, translate: Translator): string {
  switch (reason.kind) {
    case 'no-server':
    case 'no-file':
      return translate('palette.preview.unavailable');
    case 'head-only':
      return explained;
    case 'threw':
      return translate('palette.preview.couldNotRender', { reason: reason.message });
    case 'needs-props':
    case 'client-only':
    case 'rendered-nothing':
    case 'timeout':
    case 'too-large':
      return translate('palette.preview.couldNotRender', { reason: explained });
    default: {
      const exhaustive: never = reason;
      return exhaustive;
    }
  }
}

function PreviewNote({
  icon,
  reason,
  onRetry,
}: {
  readonly icon: ReactNode;
  readonly reason: TileUnavailable;
  readonly onRetry: (() => Promise<TileUnavailable | undefined>) | undefined;
}) {
  const translate = useTranslate();
  const text = unavailableText(reason, translate);
  assert(text.length > 0, 'An empty preview says why');
  return (
    <TipAnchor text={text}>
      <div className="insert-surface-note">
        <span className="insert-surface-note-icon">{icon}</span>
        <span className="insert-surface-note-text">{noteText(reason, text, translate)}</span>
        {onRetry !== undefined && (
          <button
            type="button"
            className="insert-surface-retry"
            onClick={(event) => {
              event.stopPropagation();
              void onRetry().then((failed) => {
                if (failed !== undefined) {
                  reportErrorToast(unavailableText(failed, translate));
                }
              });
            }}
            onMouseDown={(event) => event.stopPropagation()}
          >
            {translate('palette.preview.retry')}
          </button>
        )}
      </div>
    </TipAnchor>
  );
}

export function useReportVisibility(
  ref: RefObject<HTMLElement>,
  root: RefObject<HTMLElement>,
  key: string,
  report: (key: string, visible: boolean) => void,
): void {
  useEffect(() => {
    const element = ref.current;
    if (element === null || typeof IntersectionObserver === 'undefined') {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const latest = entries.at(-1);
        if (latest !== undefined) {
          report(key, latest.isIntersecting);
        }
      },
      { root: root.current, rootMargin: '200px 0px', threshold: 0 },
    );
    observer.observe(element);
    return () => {
      observer.disconnect();
      report(key, false);
    };
  }, [ref, root, key, report]);
}
