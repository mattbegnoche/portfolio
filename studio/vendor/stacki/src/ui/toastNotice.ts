import { assert } from '../../shared/core/assert';
import type { ToastRecovery } from './errorNotices';
import { toastBindingStale, type ToastBinding, type ToastSignal, type ToastTicket } from './toastRelevance';
export const TOAST_LIMIT = 5;
export type ToastKind = 'info' | 'success' | 'warning' | 'error';
export interface ToastNotice {
  readonly id: string;
  readonly message: string;
  readonly kind: ToastKind;
  readonly recovery?: readonly ToastRecovery[];
  readonly key?: string;
  readonly binding?: ToastBinding;
}

export interface ToastPlacement {
  readonly now: ToastTicket;
}

export function placeToast<Notice extends ToastNotice>(current: readonly Notice[], notice: Notice, placement: ToastPlacement): readonly Notice[] {
  assert(current.length <= TOAST_LIMIT, 'placeToast: the stack is bounded before');
  if (notice.binding !== undefined && toastBindingStale(notice.binding, placement.now)) {
    return current;
  }
  const kept = current.filter((item) => !replaces(notice, item));
  const placed = [notice, ...kept].slice(0, TOAST_LIMIT);
  assert(placed[0] === notice, 'placeToast: the newest toast is in front');
  return placed;
}

export function toastsAfterSignal<Notice extends ToastNotice>(current: readonly Notice[], signal: ToastSignal, placement: ToastPlacement): readonly Notice[] {
  const kept = current.filter((notice) => !endedBy(notice, signal, placement));
  assert(kept.length <= current.length, 'toastsAfterSignal: a signal only removes toasts');
  return kept.length === current.length ? current : kept;
}

function replaces(newer: ToastNotice, older: ToastNotice): boolean {
  if (older.message === newer.message) {
    return true;
  }
  if (newer.key === undefined) {
    return false;
  }
  return older.key === newer.key;
}

function endedBy(notice: ToastNotice, signal: ToastSignal, placement: ToastPlacement): boolean {
  switch (signal.kind) {
    case 'event':
      return notice.binding !== undefined && toastBindingStale(notice.binding, placement.now);
    case 'key':
      return notice.key === signal.key;
    default: {
      const exhaustive: never = signal;
      return exhaustive;
    }
  }
}
