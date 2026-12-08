import { err, ok, type Result } from '../core/result';
import { toRecord } from '../core/record';

export interface KeyPress {
  readonly key: string;
  readonly code: string;
  readonly metaKey: boolean;
  readonly ctrlKey: boolean;
  readonly altKey: boolean;
  readonly shiftKey: boolean;
}

export const KEY_PRESS_LIMITS = {
  nameCharsMax: 32,
} as const satisfies Record<string, number>;

export const HISTORY_SHORTCUTS = {
  'Mod+Z': 'undo',
  'Mod+Shift+Z': 'redo',
  'Mod+Y': 'redo',
} as const satisfies Record<string, 'undo' | 'redo'>;
export type HistoryStep = (typeof HISTORY_SHORTCUTS)[keyof typeof HISTORY_SHORTCUTS];

export function shortcutOfPress(press: KeyPress): string | undefined {
  const namedKeys = ['Escape', 'Enter', 'Backspace', 'Delete', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
  let name: string | undefined;
  const letterCode = /^Key([A-Z])$/.exec(press.code);
  const digitCode = /^(?:Digit|Numpad)([0-9])$/.exec(press.code);
  if (/^[A-Za-z]$/.test(press.key)) {
    name = press.key.toUpperCase();
  } else if (digitCode !== null) {
    name = digitCode[1];
  } else if (letterCode !== null && !/^[ -~]$/.test(press.key)) {
    name = letterCode[1];
  } else if (press.key === ' ') {
    name = 'Space';
  } else if (namedKeys.indexOf(press.key) >= 0) {
    name = press.key;
  } else if (/^[0-9]$/.test(press.key)) {
    name = press.key;
  } else {
    return undefined;
  }
  if (name === undefined) {
    return undefined;
  }
  const parts: string[] = [];
  if (press.metaKey || press.ctrlKey) {
    parts.push('Mod');
  }
  if (press.altKey) {
    parts.push('Alt');
  }
  if (press.shiftKey) {
    parts.push('Shift');
  }
  parts.push(name);
  return parts.join('+');
}

export function historyStepOfPress(press: KeyPress): HistoryStep | undefined {
  const shortcut = shortcutOfPress(press);
  if (shortcut === undefined) {
    return undefined;
  }
  for (const [text, step] of Object.entries(HISTORY_SHORTCUTS)) {
    if (text === shortcut) {
      return step;
    }
  }
  return undefined;
}

export function parseKeyPress(input: unknown): Result<KeyPress, string> {
  const value = toRecord(input);
  if (value === undefined) {
    return err('A key press is an object');
  }
  const key = value['key'];
  if (typeof key !== 'string') {
    return err('key must be a string');
  }
  if (key.length === 0 || key.length > KEY_PRESS_LIMITS.nameCharsMax) {
    return err(`key is 1 to ${KEY_PRESS_LIMITS.nameCharsMax} characters`);
  }
  const code = value['code'] === undefined ? '' : value['code'];
  if (typeof code !== 'string') {
    return err('code must be a string');
  }
  if (code.length > KEY_PRESS_LIMITS.nameCharsMax) {
    return err(`code is at most ${KEY_PRESS_LIMITS.nameCharsMax} characters`);
  }
  const modifiers = { metaKey: false, ctrlKey: false, altKey: false, shiftKey: false };
  for (const modifier of ['metaKey', 'ctrlKey', 'altKey', 'shiftKey'] as const) {
    const held = value[modifier] === undefined ? false : value[modifier];
    if (typeof held !== 'boolean') {
      return err(`${modifier} must be true or false`);
    }
    modifiers[modifier] = held;
  }
  return ok({ key, code, ...modifiers });
}
