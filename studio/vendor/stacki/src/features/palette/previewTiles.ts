import { useCallback, useSyncExternalStore } from 'react';
import type { ScanComponent } from '../../../shared/properties/projectScan';
import type { PreviewPriority } from '../../../shared/properties/previewQueue';
import type { TileState } from '../../../shared/properties/previewTile';
import { TILE_IDLE } from '../../../shared/properties/previewTile';
import type { TrailingSlash } from '../../editor/pageState';
import { componentPreviewURL } from './paletteModel';
import { PreviewSnapshotStore, storeFor, type TileRequest, type TileSource } from './previewSnapshotStore';
import { indexedDBPersistence } from './snapshotPersistence';
import { createFrameProducer } from './snapshotProducer';


interface HostLinks {
  resolvePreviewURL: ((url: string) => Promise<string>) | undefined;
  devURL: string | undefined;
}

const links = new Map<string, HostLinks>();

const slots = new Map<string, Map<string, HTMLElement>>();

function slotsOf(projectKey: string): Map<string, HTMLElement> {
  const found = slots.get(projectKey);
  if (found !== undefined) {
    return found;
  }
  const made = new Map<string, HTMLElement>();
  slots.set(projectKey, made);
  return made;
}

const PARKED_FRAMES_MAX = 64;
const parked = new Map<string, Map<string, HTMLIFrameElement>>();
let parkingPlace: HTMLElement | undefined;

function parkedOf(projectKey: string): Map<string, HTMLIFrameElement> {
  const found = parked.get(projectKey);
  if (found !== undefined) {
    return found;
  }
  const made = new Map<string, HTMLIFrameElement>();
  parked.set(projectKey, made);
  return made;
}

function parkingLot(): HTMLElement {
  if (parkingPlace === undefined || !parkingPlace.isConnected) {
    parkingPlace = document.createElement('div');
    parkingPlace.setAttribute('aria-hidden', 'true');
    parkingPlace.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;overflow:hidden;pointer-events:none';
    document.body.appendChild(parkingPlace);
  }
  return parkingPlace;
}

function moveFrame(target: HTMLElement, frame: HTMLIFrameElement): void {
  const mover: unknown = Reflect.get(target, 'moveBefore');
  if (typeof mover === 'function') {
    Reflect.apply(mover, target, [frame, target.firstChild]);
    return;
  }
  target.appendChild(frame);
}

export function setLiveSlot(projectKey: string, id: string, element: HTMLElement | undefined): void {
  const held = slotsOf(projectKey);
  const waiting = parkedOf(projectKey);
  if (element !== undefined) {
    held.set(id, element);
    const frame = waiting.get(id);
    if (frame !== undefined) {
      waiting.delete(id);
      moveFrame(element, frame);
    }
    return;
  }
  const frame = held.get(id)?.querySelector('iframe') ?? undefined;
  held.delete(id);
  if (frame === undefined) {
    return;
  }
  waiting.delete(id);
  waiting.set(id, frame);
  moveFrame(parkingLot(), frame);
  for (const [oldest, old] of waiting) {
    if (waiting.size <= PARKED_FRAMES_MAX) {
      break;
    }
    waiting.delete(oldest);
    old.remove();
  }
}

function dropParked(projectKey: string): void {
  const waiting = parkedOf(projectKey);
  for (const frame of waiting.values()) {
    frame.remove();
  }
  waiting.clear();
}

export function hasAnsweredFrame(projectKey: string, id: string): boolean {
  return (slotsOf(projectKey).get(id)?.querySelector('iframe[data-answered="true"]') ?? undefined) !== undefined;
}

export function hasLiveFrame(projectKey: string, id: string): boolean {
  return (slotsOf(projectKey).get(id)?.querySelector('iframe') ?? undefined) !== undefined;
}

export function previewStoreFor(
  projectKey: string,
  host: { readonly devURL: string | undefined; readonly resolvePreviewURL?: ((url: string) => Promise<string>) | undefined },
): PreviewSnapshotStore {
  const held: HostLinks = links.get(projectKey) ?? { resolvePreviewURL: undefined, devURL: undefined };
  links.set(projectKey, held);
  held.resolvePreviewURL = host.resolvePreviewURL;
  const store = storeFor(projectKey, () => {
    const produce = createFrameProducer({
      document: () => document,
      resolve: (url) => (held.resolvePreviewURL === undefined ? Promise.resolve(url) : held.resolvePreviewURL(url)),
      slot: (id) => slotsOf(projectKey).get(id),
      later: (id, message) => made.accept(id, message),
    });
    const made: PreviewSnapshotStore = new PreviewSnapshotStore(projectKey, produce, {
      persistence: indexedDBPersistence(typeof indexedDB === 'undefined' ? undefined : indexedDB),
      live: (id) => hasLiveFrame(projectKey, id),
    });
    return made;
  });
  if (held.devURL !== host.devURL) {
    if (held.devURL !== undefined) {
      dropParked(projectKey);
      store.cancelWaiting();
      store.invalidateChecks();
    }
    held.devURL = host.devURL;
  }
  return store;
}

export function tileId(component: ScanComponent): string {
  return component.file ?? [component.folder, `${component.name}.astro`].filter((part) => part !== '').join('/');
}

export function tileSource(component: ScanComponent, devURL: string | undefined, trailingSlash: TrailingSlash): TileSource | undefined {
  if (devURL === undefined) {
    return undefined;
  }
  return { id: tileId(component), name: component.name, url: componentPreviewURL(devURL, component, trailingSlash, { layout: 'snapshot' }) };
}

export function tileRequests(
  components: readonly ScanComponent[],
  devURL: string | undefined,
  trailingSlash: TrailingSlash,
  visible: ReadonlySet<string>,
): readonly TileRequest[] {
  const requests: TileRequest[] = [];
  components.forEach((component, order) => {
    const source = tileSource(component, devURL, trailingSlash);
    if (source !== undefined) {
      const priority: PreviewPriority = visible.has(source.id) ? 'visible' : 'background';
      requests.push({ source, priority, order });
    }
  });
  return requests;
}

export function useTileState(store: PreviewSnapshotStore | undefined, id: string | undefined): TileState {
  const subscribe = useCallback((listener: () => void): (() => void) => (store === undefined ? () => undefined : store.subscribe(listener)), [store]);
  return useSyncExternalStore(subscribe, () => (store === undefined || id === undefined ? TILE_IDLE : store.tile(id)));
}
