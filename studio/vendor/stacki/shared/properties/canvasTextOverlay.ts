import { list, pathText, record } from '../core/boundary';
import { assert } from '../core/assert';
import { CANVAS_TEXT_LIMIT } from './canvasText';

export type CanvasTextOverlayEvent =
  | {
      readonly type: 'avb:text-active';
      readonly session: string;
      readonly key: string;
      readonly rect?: CanvasTextBox;
      readonly blocks?: true;
    }
  | { readonly type: 'avb:text-inactive'; readonly session: string };

export interface CanvasTextBox {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export function parseCanvasTextOverlay(input: unknown): CanvasTextOverlayEvent | undefined {
  const data = record(input);
  if (data['type'] === 'avb:text-active') {
    return {
      type: 'avb:text-active',
      session: pathText(data['session']),
      key: pathText(data['key']),
      ...(data['rect'] === undefined ? {} : { rect: parseBox(data['rect']) }),
      ...(data['blocks'] === true ? { blocks: true as const } : {}),
    };
  }
  if (data['type'] === 'avb:text-inactive') {
    return { type: 'avb:text-inactive', session: pathText(data['session']) };
  }
  return undefined;
}

export interface CanvasTextFocus {
  readonly type: 'avb:text-focus';
  readonly paths: readonly string[];
  readonly occurrence?: number;
}

export const CANVAS_FOCUS_PATHS_MAX = 256;

const CANVAS_FOCUS_COPY_MAX = 100_000;

function isCopyIndex(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= CANVAS_FOCUS_COPY_MAX;
}

export function textFocusCopy(selectedOccurrence: number | undefined): number {
  const copy = selectedOccurrence ?? 0;
  assert(isCopyIndex(copy), 'Canvas text focus names a whole copy from the first');
  return copy;
}

export function canvasTextFocus(paths: readonly string[], occurrence?: number): CanvasTextFocus {
  assert(paths.length <= CANVAS_FOCUS_PATHS_MAX, 'Canvas text focus stays within its bound');
  assert(!paths.includes(''), 'Canvas text focus names real paths');
  if (occurrence === undefined) {
    return { type: 'avb:text-focus', paths };
  }
  assert(isCopyIndex(occurrence), 'Canvas text focus names a whole copy from the first');
  return { type: 'avb:text-focus', paths, occurrence };
}

export function parseCanvasTextFocus(input: unknown): CanvasTextFocus | undefined {
  const data = record(input);
  if (data['type'] !== 'avb:text-focus') {
    return undefined;
  }
  const paths = list(pathText)(data['paths']);
  if (paths.length > CANVAS_FOCUS_PATHS_MAX) {
    throw new Error('Canvas text focus exceeds limit');
  }
  const focus = { type: 'avb:text-focus', paths: paths.filter((path) => path !== '') } as const;
  const occurrence = data['occurrence'];
  if (occurrence === undefined) {
    return focus;
  }
  if (!isCopyIndex(occurrence)) {
    throw new Error('Canvas text focus names no copy');
  }
  return { ...focus, occurrence };
}

export function parseCanvasTextClose(input: unknown) {
  const data = record(input);
  if (data['type'] !== 'avb:text-close') {
    return undefined;
  }
  if (data['action'] !== 'apply' && data['action'] !== 'cancel') {
    throw new Error('Expected text editing close action');
  }
  return { session: pathText(data['session']), action: data['action'] } as const;
}

export interface CanvasTextSelectionRange {
  readonly start: number;
  readonly end: number;
  readonly rect: {
    readonly x: number;
    readonly y: number;
    readonly w: number;
    readonly h: number;
  };
}
export interface CanvasTextSelection {
  readonly type: 'avb:text-selection';
  readonly session: string;
  readonly key: string;
  readonly range: CanvasTextSelectionRange | undefined;
}

const SELECTION_PIXELS_MAX = 1_000_000;

export function parseCanvasTextSelection(input: unknown): CanvasTextSelection | undefined {
  const data = record(input);
  if (data['type'] !== 'avb:text-selection') {
    return undefined;
  }
  const session = pathText(data['session']);
  const key = pathText(data['key']);
  if (data['range'] === undefined) {
    return { type: 'avb:text-selection', session, key, range: undefined };
  }
  return { type: 'avb:text-selection', session, key, range: parseSelectionRange(data['range']) };
}

function parseSelectionRange(input: unknown): CanvasTextSelectionRange {
  const data = record(input);
  const start = selectionOffset(data['start']);
  const end = selectionOffset(data['end']);
  if (start >= end) {
    throw new Error('Expected a non-empty text selection');
  }
  const rect = record(data['rect']);
  return {
    start,
    end,
    rect: {
      x: selectionPixels(rect['x']),
      y: selectionPixels(rect['y']),
      w: selectionSize(rect['w']),
      h: selectionSize(rect['h']),
    },
  };
}

function parseBox(input: unknown): CanvasTextBox {
  const data = record(input);
  return { x: selectionPixels(data['x']), y: selectionPixels(data['y']), w: selectionSize(data['w']), h: selectionSize(data['h']) };
}

function selectionOffset(input: unknown): number {
  if (typeof input !== 'number' || !Number.isSafeInteger(input)) {
    throw new Error('Expected a text offset');
  }
  if (input < 0 || input > CANVAS_TEXT_LIMIT) {
    throw new Error('Text offset is outside the editing limit');
  }
  return input;
}

function selectionPixels(input: unknown): number {
  if (typeof input !== 'number' || !Number.isFinite(input)) {
    throw new Error('Expected a selection coordinate');
  }
  if (Math.abs(input) > SELECTION_PIXELS_MAX) {
    throw new Error('Selection coordinate is off the page');
  }
  return input;
}

function selectionSize(input: unknown): number {
  const size = selectionPixels(input);
  if (size < 0) {
    throw new Error('Expected a non-negative selection size');
  }
  return size;
}
