import { assert } from '../../shared/core/assert';

export type ToastEvent = 'edit' | 'undo' | 'redo' | 'document' | 'selection';

export interface ToastTicket {
  readonly edits: number;
  readonly steps: number;
  readonly documents: number;
  readonly selections: number;
}

export interface ToastBinding {
  readonly ticket: ToastTicket;
  readonly editsOwn: 0 | 1;
  readonly selection: 'keep' | 'dismiss';
}

export type ToastSignal = { readonly kind: 'event' } | { readonly kind: 'key'; readonly key: string };

const LISTENERS_MAX = 8;

let counts: ToastTicket = { edits: 0, steps: 0, documents: 0, selections: 0 };
const listeners = new Set<(signal: ToastSignal) => void>();

export function toastTicket(): ToastTicket {
  return counts;
}

export function noteToastEvent(event: ToastEvent): void {
  counts = counted(counts, event);
  assert(Number.isSafeInteger(counts.edits + counts.steps + counts.documents + counts.selections), 'noteToastEvent: the counts stay exact');
  signalToasts({ kind: 'event' });
}

export function signalToastKey(key: string): void {
  assert(key.length > 0, 'signalToastKey: a key has characters');
  signalToasts({ kind: 'key', key });
}

export function subscribeToastSignals(listener: (signal: ToastSignal) => void): () => void {
  assert(listeners.size < LISTENERS_MAX, 'subscribeToastSignals: toast stores are bounded');
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function toastBindingStale(binding: ToastBinding, now: ToastTicket): boolean {
  const ticket = binding.ticket;
  assert(now.edits >= ticket.edits, 'toastBindingStale: edits only grow');
  assert(now.steps >= ticket.steps, 'toastBindingStale: steps only grow');
  assert(now.documents >= ticket.documents, 'toastBindingStale: documents only grow');
  assert(now.selections >= ticket.selections, 'toastBindingStale: selections only grow');
  if (now.steps > ticket.steps) {
    return true;
  }
  if (now.documents > ticket.documents) {
    return true;
  }
  if (now.edits - ticket.edits > binding.editsOwn) {
    return true;
  }
  if (binding.selection === 'dismiss') {
    return now.selections > ticket.selections;
  }
  return false;
}

function counted(current: ToastTicket, event: ToastEvent): ToastTicket {
  switch (event) {
    case 'edit':
      return { ...current, edits: current.edits + 1 };
    case 'undo':
    case 'redo':
      return { ...current, steps: current.steps + 1 };
    case 'document':
      return { ...current, documents: current.documents + 1 };
    case 'selection':
      return { ...current, selections: current.selections + 1 };
    default: {
      const exhaustive: never = event;
      return exhaustive;
    }
  }
}

function signalToasts(signal: ToastSignal): void {
  for (const listener of [...listeners]) {
    listener(signal);
  }
}
