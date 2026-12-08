
import { createContext } from 'react';

export interface NavigatorSelection {
  readonly selectedId: string | undefined;
  readonly selectedPseudo: 'before' | 'after' | undefined;
}

export interface NavigatorSelectionStore {
  readonly get: () => NavigatorSelection;
  readonly set: (next: NavigatorSelection) => void;
  readonly subscribe: (listener: () => void) => () => void;
}

export function createNavigatorSelectionStore(initial: NavigatorSelection): NavigatorSelectionStore {
  let current = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => current,
    set: (next) => {
      if (next.selectedId === current.selectedId) {
        if (next.selectedPseudo === current.selectedPseudo) {
          return;
        }
      }
      current = next;
      for (const listener of [...listeners]) {
        listener();
      }
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export const NavigatorSelectionContext = createContext<NavigatorSelectionStore | undefined>(undefined);
