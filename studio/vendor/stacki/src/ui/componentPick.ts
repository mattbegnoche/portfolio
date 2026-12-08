import { useEffect, useState } from 'react';
import { assert } from '../../shared/core/assert';


export interface ComponentRequest {
  readonly name: string;
  readonly current: string;
  readonly onPick: (file: string) => void;
}

export type ComponentPickEnd = 'picked' | 'cancelled' | 'left';

export type ComponentPickEvent = { readonly kind: 'open'; readonly request: ComponentRequest } | { readonly kind: 'end'; readonly how: ComponentPickEnd };

type ComponentListener = (event: ComponentPickEvent) => void;

const LISTENERS_MAX = 8;

const listeners = new Set<ComponentListener>();
let pending: ComponentRequest | undefined = undefined;

export function onComponentRequest(listener: ComponentListener): () => void {
  listeners.add(listener);
  assert(listeners.size <= LISTENERS_MAX, 'componentPick: listener bound exceeded');
  return () => {
    listeners.delete(listener);
  };
}

export function requestComponent(request: ComponentRequest): void {
  assert(request.current.length > 0, 'componentPick: a switch names the component in use');
  pending = request;
  emit({ kind: 'open', request });
}

export function getPendingComponent(): ComponentRequest | undefined {
  return pending;
}

export function answerComponentRequest(file: string): void {
  const request = pending;
  if (request === undefined) {
    return;
  }
  assert(file.length > 0, 'componentPick: a pick names a file');
  pending = undefined;
  emit({ kind: 'end', how: 'picked' });
  request.onPick(file);
}

export function endComponentRequest(how: Exclude<ComponentPickEnd, 'picked'>): void {
  if (pending === undefined) {
    return;
  }
  pending = undefined;
  emit({ kind: 'end', how });
}

export type ComponentPickTab<T> = { readonly kind: 'open' } | { readonly kind: 'restore'; readonly tab: T } | { readonly kind: 'stay' };

export function componentPickTab<T>(event: ComponentPickEvent, tabBefore: T): ComponentPickTab<T> {
  switch (event.kind) {
    case 'open':
      assert(event.request.current.length > 0, 'componentPick: a switch names the component in use');
      return { kind: 'open' };
    case 'end':
      switch (event.how) {
        case 'picked':
        case 'cancelled':
          return { kind: 'restore', tab: tabBefore };
        case 'left':
          return { kind: 'stay' };
        default: {
          const exhaustive: never = event.how;
          return exhaustive;
        }
      }
    default: {
      const exhaustive: never = event;
      return exhaustive;
    }
  }
}

export function followComponentPicks<T>(components: T, setPanel: (update: (current: T) => T) => void): () => void {
  let before: { readonly panel: T } | undefined = undefined;
  return onComponentRequest((event) => {
    const next = componentPickTab(event, before);
    switch (next.kind) {
      case 'open':
        setPanel((current) => {
          before = { panel: current };
          return components;
        });
        return;
      case 'restore': {
        const remembered = next.tab;
        before = undefined;
        assert(remembered !== undefined, 'componentPick: an end follows an open');
        setPanel((current) => (current === components ? remembered.panel : current));
        return;
      }
      case 'stay':
        return;
      default: {
        const exhaustive: never = next;
        return exhaustive;
      }
    }
  });
}

function emit(event: ComponentPickEvent): void {
  for (const listener of [...listeners]) {
    listener(event);
  }
}

export function usePickedComponentName(): string | undefined {
  const [name, setName] = useState<string | undefined>(() => pending?.name);
  useEffect(() => {
    setName(pending?.name);
    return onComponentRequest((event) => setName(event.kind === 'open' ? event.request.name : undefined));
  }, []);
  return name;
}
