import type { GridMove } from './gridSelection';

export type GridKeyAction =
  | { readonly kind: 'move'; readonly move: GridMove; readonly extend: boolean }
  | { readonly kind: 'edit' }
  | { readonly kind: 'type'; readonly text: string }
  | { readonly kind: 'toggle' }
  | { readonly kind: 'collapse' }
  | { readonly kind: 'clear' }
  | { readonly kind: 'none' };

export interface GridKey {
  readonly key: string;
  readonly shiftKey: boolean;
  readonly altKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
}

const ARROWS: Readonly<Record<string, GridMove>> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  Home: 'rowStart',
  End: 'rowEnd',
};

export function gridKeyAction(event: GridKey): GridKeyAction {
  const command = event.ctrlKey || event.metaKey;
  const arrow = ARROWS[event.key];
  if (arrow !== undefined) {
    return command ? { kind: 'none' } : { kind: 'move', move: arrow, extend: event.shiftKey };
  }
  if (command || event.altKey) {
    return { kind: 'none' };
  }
  switch (event.key) {
    case 'Tab':
      return { kind: 'move', move: event.shiftKey ? 'previous' : 'next', extend: false };
    case 'Enter':
      return event.shiftKey ? { kind: 'move', move: 'up', extend: false } : { kind: 'edit' };
    case 'F2':
      return { kind: 'edit' };
    case ' ':
      return { kind: 'toggle' };
    case 'Escape':
      return { kind: 'collapse' };
    case 'Delete':
    case 'Backspace':
      return { kind: 'clear' };
    default:
      return [...event.key].length === 1 ? { kind: 'type', text: event.key } : { kind: 'none' };
  }
}
