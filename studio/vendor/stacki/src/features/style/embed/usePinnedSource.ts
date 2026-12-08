
import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { getHost, walkNodes } from '../model/host';
import {
  pinnedLocationGone,
  pinnedLocationOf,
  resolvePinnedLocation,
  samePinnedLocation,
  type PinInventory,
  type PinMissReason,
  type PinResolution,
  type PinSourceFact,
  type PinnedLocation,
  type TagScope,
} from '../model/pinnedLocation';
import { onPinnedLocation, pinLocation, pinnedLocationSnapshot, unpinLocation } from '../model/pinnedLocationStore';
import type { EmbedDocument } from '../model/webflow';

export interface PinnedSource {
  readonly pin: PinnedLocation | undefined;
  readonly resolution: PinResolution;
  readonly isPinned: (key: string) => boolean;
  readonly canPin: (key: string) => boolean;
  readonly togglePin: (key: string, label: string) => void;
  readonly unpin: () => void;
}

export interface SourcePinView {
  readonly status:
    | { readonly kind: 'none' }
    | { readonly kind: 'applies'; readonly label: string }
    | { readonly kind: 'not-here'; readonly label: string; readonly reason: PinMissReason };
  readonly isPinned: PinnedSource['isPinned'];
  readonly canPin: PinnedSource['canPin'];
  readonly togglePin: PinnedSource['togglePin'];
  readonly unpin: PinnedSource['unpin'];
}

export function usePinnedSource(embedList: readonly EmbedDocument[], contextSource: string | undefined): PinnedSource {
  const held = useSyncExternalStore(onPinnedLocation, pinnedLocationSnapshot);
  const host = getHost();
  const projectPath = host.projectPath;
  const pin = held !== undefined && held.projectPath === projectPath ? held.pin : undefined;
  const sources = useMemo(() => embedList.map(sourceFact), [embedList]);
  const resolution = useMemo(() => resolvePinnedLocation(pin, { sources, contextSource }), [pin, sources, contextSource]);
  const pinnedKey = useMemo(() => (pin === undefined ? undefined : pinnedKeyOf(pin, sources)), [pin, sources]);

  usePinLetGo(pin, projectPath);

  const isPinned = useCallback((key: string) => pinnedKey !== undefined && pinnedKey === key, [pinnedKey]);
  const canPin = useCallback((key: string) => pinnedLocationOf(key, '', sources) !== undefined, [sources]);
  const togglePin = useCallback(
    (key: string, label: string) => {
      const next = pinnedLocationOf(key, label, sources);
      if (next === undefined || projectPath === undefined) {
        return;
      }
      if (samePinnedLocation(pin, next)) {
        unpinLocation();
      } else {
        pinLocation(projectPath, next);
      }
    },
    [pin, projectPath, sources],
  );
  return { pin, resolution, isPinned, canPin, togglePin, unpin: unpinLocation };
}

function usePinLetGo(pin: PinnedLocation | undefined, projectPath: string | undefined): void {
  const host = getHost();
  const stylesheetKey = host.files.map((file) => file.path).join('\u0000');
  const componentKey = host.astroFiles.map((file) => file.path).join('\u0000');
  const openFile = openFileTags(host.openFilePath);
  const openKey = openFile === undefined ? '' : `${openFile.path}\u0000${openFile.tagScopes.join(',')}`;
  useEffect(() => {
    if (pin === undefined || projectPath === undefined) {
      return;
    }
    const now = getHost();
    const inventory: PinInventory = {
      stylesheetPaths: now.files.map((file) => file.path),
      componentPaths: now.astroFiles.map((file) => file.path),
      openFile: openFileTags(now.openFilePath),
    };
    if (pinnedLocationGone(pin, inventory)) {
      unpinLocation();
    }
  }, [pin, projectPath, stylesheetKey, componentKey, openKey]);
}

function openFileTags(openFilePath: string | undefined): PinInventory['openFile'] {
  if (openFilePath === undefined) {
    return undefined;
  }
  const tagScopes: TagScope[] = [];
  walkNodes(getHost().nodes, (node) => {
    if (node.kind === 'raw' && node.name === 'style') {
      tagScopes.push(node.props?.['is:global'] ? 'global' : 'scoped');
    }
  });
  return { path: openFilePath, tagScopes };
}

function sourceFact(embedDocument: EmbedDocument): PinSourceFact {
  const { key, order, origin, styleTag } = embedDocument.source;
  return {
    key,
    order,
    origin: origin.kind === 'node' ? { kind: 'node', filePath: origin.filePath } : { kind: origin.kind, path: origin.path },
    tagScope: styleTag?.scope,
  };
}

function pinnedKeyOf(pin: PinnedLocation, sources: readonly PinSourceFact[]): string | undefined {
  const resolution = resolvePinnedLocation(pin, { sources, contextSource: undefined });
  return resolution.kind === 'applies' ? resolution.key : undefined;
}
