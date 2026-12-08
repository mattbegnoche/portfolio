import { parsePreviewSnapshotMessage, parsePreviewUnchangedMessage, type PreviewSnapshotMessage } from '../../../shared/properties/previewSnapshot';
import { parseComponentPreviewMessage } from './paletteModel';
import { STILL_PAGE_FRAME } from '../../../shared/properties/canvasScrollbar';
import { RENDER_TIMEOUT_MS, type ProduceOutcome, type Producer, type TileSource } from './previewSnapshotStore';


export const SILENT_AFTER_LOAD_MS = 10_000;

export const FRAME_CONTAINER_STYLE = 'position:fixed;left:0;top:0;width:1200px;height:800px;opacity:0;pointer-events:none;overflow:hidden;z-index:-1';

export interface FrameProducerOptions {
  readonly document: () => Document;
  readonly resolve?: ((url: string) => Promise<string>) | undefined;
  readonly slot?: ((id: string) => HTMLElement | undefined) | undefined;
  readonly later?: ((id: string, message: PreviewSnapshotMessage) => void) | undefined;
}

export function createFrameProducer({ document: hostDocument, resolve, slot, later }: FrameProducerOptions): Producer {
  let container: HTMLElement | undefined;
  const hold = (): HTMLElement => {
    if (container === undefined || !container.isConnected) {
      container = hostDocument().createElement('div');
      container.setAttribute('aria-hidden', 'true');
      container.style.cssText = FRAME_CONTAINER_STYLE;
      hostDocument().body.appendChild(container);
    }
    return container;
  };
  return async (source: TileSource, knownKey: string | undefined): Promise<ProduceOutcome> => {
    const place = slot?.(source.id);
    const withKnown = knownKey === undefined || place !== undefined ? source.url : `${source.url}&known=${knownKey}`;
    let url: string;
    try {
      url = resolve === undefined ? withKnown : await resolve(withKnown);
    } catch {
      return { kind: 'unresolved' };
    }
    return await new Promise<ProduceOutcome>((done) => {
      const frame = hostDocument().createElement('iframe');
      // eslint-disable-next-line stacki/no-native-title -- names an iframe, never shown on hover
      frame.title = `${source.name} preview`;
      frame.tabIndex = -1;
      frame.setAttribute('sandbox', 'allow-scripts allow-same-origin');
      frame.setAttribute('scrolling', STILL_PAGE_FRAME.scrolling);
      frame.className = 'insert-live-frame';
      frame.style.cssText = place === undefined ? 'width:1200px;height:800px;border:0' : 'width:1200px;height:100%;border:0';
      let silence: ReturnType<typeof setTimeout> | undefined;
      let sawReady = false;
      let answered = false;
      const stop = (): void => {
        clearTimeout(overall);
        clearTimeout(silence);
      };
      const finish = (outcome: ProduceOutcome): void => {
        stop();
        answered = true;
        const stays = outcome.kind === 'snapshot' && place !== undefined && frame.isConnected;
        if (stays) {
          frame.dataset['answered'] = 'true';
        } else {
          window.removeEventListener('message', receive);
          frame.remove();
        }
        done(outcome);
      };
      const receive = (event: MessageEvent<unknown>): void => {
        if (!frame.isConnected) {
          window.removeEventListener('message', receive);
          return;
        }
        if (event.source !== frame.contentWindow) {
          return;
        }
        const snapshot = parsePreviewSnapshotMessage(event.data);
        if (snapshot !== undefined) {
          if (answered) {
            later?.(source.id, snapshot);
          } else {
            finish({ kind: 'snapshot', message: snapshot });
          }
          return;
        }
        if (answered) {
          return;
        }
        const unchanged = parsePreviewUnchangedMessage(event.data);
        if (unchanged !== undefined) {
          finish({ kind: 'unchanged', key: unchanged.key });
          return;
        }
        const status = parseComponentPreviewMessage(event.data);
        if (status?.status === 'empty') {
          finish({ kind: 'empty', reason: status.reason ?? 'The component rendered nothing.' });
        } else if (status?.status === 'ready') {
          sawReady = true;
        }
      };
      const gone = (): boolean => place !== undefined && !frame.isConnected;
      const overall = setTimeout(() => finish(gone() ? { kind: 'abandoned' } : { kind: 'timeout' }), RENDER_TIMEOUT_MS);
      window.addEventListener('message', receive);
      frame.addEventListener('load', () => {
        if (answered) {
          return;
        }
        silence = setTimeout(() => {
          finish(
            gone()
              ? { kind: 'abandoned' }
              : sawReady
                ? { kind: 'timeout' }
                : { kind: 'empty', reason: 'Threw: The preview page loaded but did not render the component. Open it on a page to see the error.' },
          );
        }, SILENT_AFTER_LOAD_MS);
      });
      frame.src = url;
      if (place === undefined) {
        hold().appendChild(frame);
      } else {
        for (const previous of Array.from(place.querySelectorAll('iframe'))) {
          previous.remove();
        }
        place.appendChild(frame);
      }
    });
  };
}
