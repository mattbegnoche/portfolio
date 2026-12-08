import { useSyncExternalStore } from 'react';
import { assert } from '../../../../shared/core/assert';

export type CmsItemsView = 'list' | 'table';

const STORAGE_KEY = 'stacki:cms-items-view';
const LISTENERS_MAX = 64;
const listeners = new Set<() => void>();
let current: CmsItemsView | undefined;

export function readItemsView(stored: unknown): CmsItemsView {
  return stored === 'table' ? 'table' : 'list';
}

function snapshot(): CmsItemsView {
  if (current === undefined) {
    current = readItemsView(storedText());
  }
  return current;
}

function storedText(): string | undefined {
  try {
    return localStorage.getItem(STORAGE_KEY) ?? undefined;
  } catch {
    return undefined;
  }
}

export function setItemsView(view: CmsItemsView): void {
  current = view;
  try {
    localStorage.setItem(STORAGE_KEY, view);
  } catch {
  }
  for (const listener of listeners) {
    listener();
  }
  assert(snapshot() === view, 'setItemsView: the choice is current at once');
}

function subscribe(listener: () => void): () => void {
  assert(listeners.size < LISTENERS_MAX, 'useItemsView: listeners are bounded');
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useItemsView(): CmsItemsView {
  return useSyncExternalStore(subscribe, snapshot, () => 'list');
}
