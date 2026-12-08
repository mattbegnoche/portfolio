import { useCallback, useEffect, useRef, useState } from 'react';
import { assert } from '../../../../../shared/core/assert';
import type { RemoteDocument, RemoteResult } from '../../../../../shared/properties/cmsRemote';
import { remoteDocument } from '../../../../ipc/remoteSource';
import { DOCUMENTS, documentKey } from '../../remoteCmsCache';
import { TABLE_LIMITS } from '../tableLimits';

export interface RemoteRows {
  readonly version: number;
  readonly documentOf: (id: string) => RemoteResult<RemoteDocument> | undefined;
  readonly request: (ids: readonly string[]) => void;
  readonly requestAll: (ids: readonly string[]) => void;
  readonly remember: (document: RemoteDocument) => void;
  readonly reread: () => void;
}

export function useRemoteRows(projectPath: string, connectionId: string): RemoteRows {
  const [version, setVersion] = useState(0);
  const queue = useRef<readonly string[]>([]);
  const background = useRef<readonly string[]>([]);
  const inFlight = useRef(0);
  const fresh = useRef(new Set<string>());
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  const pump = useCallback(() => {
    while (inFlight.current < TABLE_LIMITS.readsInFlightMax && queue.current.length + background.current.length > 0 && live.current) {
      const visible = queue.current.length > 0;
      const [id, ...rest] = visible ? queue.current : background.current;
      if (visible) {
        queue.current = rest;
      } else {
        background.current = rest;
      }
      if (id === undefined || fresh.current.has(id)) {
        continue;
      }
      fresh.current.add(id);
      inFlight.current += 1;
      void DOCUMENTS.load(documentKey(connectionId, id), () => remoteDocument(projectPath, connectionId, id)).then((result) => {
        inFlight.current -= 1;
        assert(inFlight.current >= 0, 'useRemoteRows: reads finish once');
        if (!result.ok) {
          fresh.current.delete(id);
        }
        if (live.current) {
          setVersion((value) => value + 1);
          pump();
        }
      });
    }
  }, [projectPath, connectionId]);
  const shown = useRef<readonly string[]>([]);
  const request = useCallback(
    (ids: readonly string[]) => {
      shown.current = ids.slice(0, TABLE_LIMITS.readsQueuedMax);
      queue.current = ids.filter((id) => !fresh.current.has(id)).slice(0, TABLE_LIMITS.readsQueuedMax);
      pump();
    },
    [pump],
  );
  const reread = useCallback(() => {
    fresh.current.clear();
    queue.current = shown.current;
    pump();
  }, [pump]);
  const requestAll = useCallback(
    (ids: readonly string[]) => {
      background.current = ids.filter((id) => !fresh.current.has(id)).slice(0, TABLE_LIMITS.readsForViewMax);
      pump();
    },
    [pump],
  );
  const documentOf = useCallback((id: string) => DOCUMENTS.get(documentKey(connectionId, id)), [connectionId]);
  const remember = useCallback(
    (document: RemoteDocument) => {
      DOCUMENTS.set(documentKey(connectionId, document.id), document);
      fresh.current.add(document.id);
      if (live.current) {
        setVersion((value) => value + 1);
      }
    },
    [connectionId],
  );
  return { version, documentOf, request, requestAll, remember, reread };
}
