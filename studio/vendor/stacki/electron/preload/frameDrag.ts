
import { assert } from '../../shared/core/assert';
import { isElement, type Rect } from './frameBasics';
import { canvasInert, canvasSelects } from './frameInteraction';
import { parentPath } from './framePaths';
import { activeScope, elementsWithPath, inScope, pathsOf, PATH_ATTR, regions, runsOf } from './frameRegions';
import { rectsForPath } from './frameMeasure';
import { scrollPageBy } from './frameScrollbar';
import { isCanvasTextEditing } from './frameTextEditing';
import { canvasResizePress, pressedCanvasBox } from './frameCanvasPress';

export const FRAME_DRAG_LIMITS = {
  startDistancePx: 6,
  levelsMax: 65,
  childrenMax: 256,
  edgeScrollPx: 40,
  edgeScrollStepPxMax: 24,
} as const satisfies Record<string, number>;

type Flow = 'block' | 'column' | 'column-reverse' | 'row' | 'row-reverse' | 'grid' | 'wrap';

interface WireLevel {
  readonly path: string;
  readonly box: Rect;
  readonly content: Rect;
  readonly flow: Flow;
  readonly children?: readonly { readonly path: string; readonly box: Rect }[];
}

export type DragLocate = (x: number, y: number) => { readonly path: string; readonly occurrence: number } | undefined;

type Phase =
  | { readonly kind: 'idle' }
  | { readonly kind: 'pressed'; readonly x: number; readonly y: number; readonly path: string; readonly occurrence: number }
  | { readonly kind: 'dragging'; readonly path: string; x: number; y: number }
  | { readonly kind: 'ended' };

let phase: Phase = { kind: 'idle' };
let locate: DragLocate | undefined;
let post: (message: unknown) => void = () => undefined;
let probeFrame: number | undefined;
let scrollFrame: number | undefined;
let nativePoint: { readonly x: number; readonly y: number; readonly outside: boolean } | undefined;
let childIndex: ReadonlyMap<string, readonly string[]> = new Map();
const cursorStyleId = 'avb-drag-cursor';

export function installCanvasDrag(options: { readonly locate: DragLocate; readonly send: (message: unknown) => void }): void {
  locate = options.locate;
  post = options.send;
  window.addEventListener('pointerdown', onPointerDown, true);
  window.addEventListener('pointermove', onPointerMove, true);
  window.addEventListener('pointerup', onPointerUp, true);
  window.addEventListener('pointercancel', () => cancel('interrupted'), true);
  window.addEventListener('blur', () => cancel('interrupted'));
  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('dragover', onNativeOver, true);
  window.addEventListener('dragleave', onNativeLeave, true);
  window.addEventListener('drop', onNativeDrop, true);
}

export function receiveDragMessage(data: unknown): boolean {
  if (typeof data !== 'object' || data === null) {
    return false;
  }
  const type: unknown = Reflect.get(data, 'type');
  if (type === 'avb:drag-feedback') {
    const allowed: unknown = Reflect.get(data, 'allowed');
    if (phase.kind === 'dragging' && typeof allowed === 'boolean') {
      showCursor(allowed ? 'grabbing' : 'not-allowed');
    }
    return true;
  }
  if (type === 'avb:drag-stop') {
    if (phase.kind === 'dragging') {
      finish({ kind: 'ended' });
    } else if (phase.kind === 'pressed') {
      phase = { kind: 'idle' };
    }
    return true;
  }
  return false;
}

export function canvasDragging(): boolean {
  return phase.kind === 'dragging';
}

function onPointerDown(event: PointerEvent): void {
  phase = { kind: 'idle' };
  if (event.button !== 0) {
    return;
  }
  if (!canvasSelects()) {
    return;
  }
  if (!canvasInert()) {
    return;
  }
  if (event.metaKey || event.ctrlKey || event.shiftKey) {
    return;
  }
  if (isCanvasTextEditing(event.target)) {
    return;
  }
  if (pressedCanvasBox(event.target)) {
    return;
  }
  if (canvasResizePress(document.documentElement)) {
    return;
  }
  const hit = locate?.(event.clientX, event.clientY);
  if (hit === undefined) {
    return;
  }
  phase = { kind: 'pressed', x: event.clientX, y: event.clientY, path: hit.path, occurrence: hit.occurrence };
}

function onPointerMove(event: PointerEvent): void {
  if (phase.kind === 'pressed') {
    if ((event.buttons & 1) === 0) {
      phase = { kind: 'idle' };
      return;
    }
    if (Math.hypot(event.clientX - phase.x, event.clientY - phase.y) < FRAME_DRAG_LIMITS.startDistancePx) {
      return;
    }
    const pressed = phase;
    phase = { kind: 'dragging', path: pressed.path, x: event.clientX, y: event.clientY };
    childIndex = buildChildIndex();
    showCursor('grabbing');
    post({ type: 'avb:drag-start', path: pressed.path, occurrence: pressed.occurrence, x: pressed.x, y: pressed.y });
    scheduleProbe();
    return;
  }
  if (phase.kind === 'dragging') {
    event.preventDefault();
    phase.x = event.clientX;
    phase.y = event.clientY;
    scheduleProbe();
    scheduleEdgeScroll();
  }
}

function onPointerUp(event: PointerEvent): void {
  if (phase.kind === 'dragging') {
    const outside = outsideViewport(event.clientX, event.clientY);
    sendProbe('pointer', { x: event.clientX, y: event.clientY });
    post({ type: 'avb:drag-end', source: 'pointer', x: event.clientX, y: event.clientY, outside });
    finish({ kind: 'idle' });
    return;
  }
  phase = { kind: 'idle' };
}

function onKeyDown(event: KeyboardEvent): void {
  if (event.key !== 'Escape') {
    return;
  }
  if (phase.kind !== 'dragging') {
    return;
  }
  event.preventDefault();
  event.stopImmediatePropagation();
  post({ type: 'avb:drag-cancel', reason: 'escape' });
  finish({ kind: 'ended' });
}

function cancel(reason: 'interrupted'): void {
  if (phase.kind === 'dragging') {
    post({ type: 'avb:drag-cancel', reason });
  }
  finish({ kind: 'idle' });
}

function finish(next: Phase): void {
  assert(next.kind === 'idle' || next.kind === 'ended', 'finish: a drag ends idle or ended');
  phase = next;
  if (probeFrame !== undefined) {
    cancelAnimationFrame(probeFrame);
    probeFrame = undefined;
  }
  if (scrollFrame !== undefined) {
    cancelAnimationFrame(scrollFrame);
    scrollFrame = undefined;
  }
  childIndex = new Map();
  showCursor(undefined);
}

function scheduleProbe(): void {
  if (probeFrame !== undefined) {
    return;
  }
  probeFrame = requestAnimationFrame(() => {
    probeFrame = undefined;
    if (phase.kind === 'dragging') {
      sendProbe('pointer', { x: phase.x, y: phase.y });
    } else if (nativePoint !== undefined) {
      sendProbe('native', nativePoint);
    }
  });
}

function sendProbe(source: 'pointer' | 'native', point: { readonly x: number; readonly y: number }): void {
  const outside = outsideViewport(point.x, point.y);
  const levels = outside ? [] : measureLevels(point.x, point.y);
  const dragged = phase.kind === 'dragging' ? (rectsForPath(phase.path) ?? []).slice(0, FRAME_DRAG_LIMITS.childrenMax) : [];
  post({ type: 'avb:drag-over', source, x: point.x, y: point.y, outside, levels, dragged });
}

function scheduleEdgeScroll(): void {
  if (scrollFrame !== undefined) {
    return;
  }
  scrollFrame = requestAnimationFrame(edgeScrollTick);
}

function edgeScrollTick(): void {
  scrollFrame = undefined;
  if (phase.kind !== 'dragging') {
    return;
  }
  const step = edgeScrollStep(phase.y, window.innerHeight);
  if (step === 0) {
    return;
  }
  if (!scrollPageBy(step)) {
    return;
  }
  scheduleProbe();
  scrollFrame = requestAnimationFrame(edgeScrollTick);
}

export function edgeScrollStep(y: number, height: number): number {
  const band = FRAME_DRAG_LIMITS.edgeScrollPx;
  if (height < band * 3) {
    return 0;
  }
  if (y < band) {
    return -Math.ceil(((band - Math.max(y, 0)) / band) * FRAME_DRAG_LIMITS.edgeScrollStepPxMax);
  }
  if (y > height - band) {
    return Math.ceil(((Math.min(y, height) - (height - band)) / band) * FRAME_DRAG_LIMITS.edgeScrollStepPxMax);
  }
  return 0;
}

function outsideViewport(x: number, y: number): boolean {
  if (x < 0 || y < 0) {
    return true;
  }
  return x > window.innerWidth || y > window.innerHeight;
}


function nativePayload(event: DragEvent): boolean {
  const types = event.dataTransfer?.types ?? [];
  return types.includes('avb/component') || types.includes('avb/node') || types.includes('avb/insert');
}

function onNativeOver(event: DragEvent): void {
  if (!canvasSelects() || !nativePayload(event)) {
    return;
  }
  event.preventDefault();
  if (childIndex.size === 0) {
    childIndex = buildChildIndex();
  }
  nativePoint = { x: event.clientX, y: event.clientY, outside: false };
  scheduleProbe();
}

function onNativeLeave(event: DragEvent): void {
  if (nativePoint === undefined) {
    return;
  }
  if (event.relatedTarget !== null) {
    return;
  }
  nativePoint = undefined;
  childIndex = new Map();
  post({ type: 'avb:drag-over', source: 'native', x: event.clientX, y: event.clientY, outside: true, levels: [], dragged: [] });
}

function onNativeDrop(event: DragEvent): void {
  if (!canvasSelects() || !nativePayload(event)) {
    return;
  }
  event.preventDefault();
  sendProbe('native', { x: event.clientX, y: event.clientY });
  post({ type: 'avb:drag-end', source: 'native', x: event.clientX, y: event.clientY, outside: false });
  nativePoint = undefined;
  childIndex = new Map();
}


const ROOT = '';

function measureLevels(x: number, y: number): WireLevel[] {
  const hit = locate?.(x, y);
  const chain: string[] = [];
  for (let path = hit?.path; path !== undefined && chain.length < FRAME_DRAG_LIMITS.levelsMax - 1; path = parentPath(path)) {
    chain.push(path);
  }
  chain.push(ROOT);
  return chain.map((path, depth) => measureLevel(path, { x, y }, depth < 2 ? 'children' : 'own'));
}

function measureLevel(path: string, point: { readonly x: number; readonly y: number }, measure: 'children' | 'own'): WireLevel {
  const childPaths = childIndex.get(path) ?? [];
  const container = containerOf(path, childPaths);
  const box = path === ROOT ? rootBox() : (nearestRect(rectsForPath(path) ?? [], point) ?? rectOf(container));
  const children = measure === 'children' ? measureChildren(childPaths, point) : undefined;
  const flow = flowOf(container, children ?? []);
  return { path, box, content: contentRect(container, box), flow, ...(children === undefined ? {} : { children }) };
}

function measureChildren(childPaths: readonly string[], point: { readonly x: number; readonly y: number }): { readonly path: string; readonly box: Rect }[] {
  const measured: { readonly path: string; readonly box: Rect; readonly distance: number }[] = [];
  for (const childPath of childPaths) {
    const box = nearestRect(rectsForPath(childPath) ?? [], point);
    if (box !== undefined && (box.w > 0 || box.h > 0)) {
      measured.push({ path: childPath, box, distance: distanceTo(box, point) });
    }
  }
  if (measured.length > FRAME_DRAG_LIMITS.childrenMax) {
    measured.sort((left, right) => left.distance - right.distance);
    measured.length = FRAME_DRAG_LIMITS.childrenMax;
  }
  return measured.map(({ path, box }) => ({ path, box }));
}

function containerOf(path: string, childPaths: readonly string[]): Element {
  for (const childPath of childPaths) {
    const element = firstElement(childPath);
    if (element?.parentElement) {
      return element.parentElement;
    }
  }
  if (path !== ROOT) {
    const own = firstElement(path);
    if (own !== undefined) {
      return own;
    }
  }
  return document.body;
}

function firstElement(path: string): Element | undefined {
  for (const run of runsOf(path) ?? []) {
    const element = run.find(isElement);
    if (element !== undefined) {
      return element;
    }
  }
  return elementsWithPath(path)[0];
}

function flowOf(container: Element, children: readonly { readonly box: Rect }[]): Flow {
  const style = getComputedStyle(container);
  const display = style.display;
  if (display.includes('grid')) {
    return 'grid';
  }
  if (display.includes('flex')) {
    const direction = style.flexDirection;
    if (direction === 'column' || direction === 'column-reverse') {
      return direction;
    }
    if (style.flexWrap !== 'nowrap') {
      return 'wrap';
    }
    return direction === 'row-reverse' ? 'row-reverse' : 'row';
  }
  const [first, second] = children;
  if (first !== undefined && second !== undefined) {
    if (first.box.y < second.box.y + second.box.h && second.box.y < first.box.y + first.box.h) {
      return 'wrap';
    }
  }
  return 'block';
}

function contentRect(container: Element, box: Rect): Rect {
  const style = getComputedStyle(container);
  const left = px(style.paddingLeft) + px(style.borderLeftWidth);
  const right = px(style.paddingRight) + px(style.borderRightWidth);
  const top = px(style.paddingTop) + px(style.borderTopWidth);
  const bottom = px(style.paddingBottom) + px(style.borderBottomWidth);
  const own = container === document.body ? box : rectOf(container);
  return { x: own.x + left, y: own.y + top, w: Math.max(0, own.w - left - right), h: Math.max(0, own.h - top - bottom) };
}

function px(value: string): number {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function rectOf(element: Element): Rect {
  const bounds = element.getBoundingClientRect();
  return { x: bounds.left, y: bounds.top, w: bounds.width, h: bounds.height };
}

function rootBox(): Rect {
  const body = document.body.getBoundingClientRect();
  return { x: 0, y: body.top, w: window.innerWidth, h: Math.max(body.height, window.innerHeight - body.top) };
}

function nearestRect(rects: readonly Rect[], point: { readonly x: number; readonly y: number }): Rect | undefined {
  let best: Rect | undefined;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const rect of rects) {
    const distance = distanceTo(rect, point);
    if (distance < bestDistance) {
      best = rect;
      bestDistance = distance;
    }
  }
  return best;
}

function distanceTo(rect: Rect, point: { readonly x: number; readonly y: number }): number {
  const dx = Math.max(rect.x - point.x, 0, point.x - (rect.x + rect.w));
  const dy = Math.max(rect.y - point.y, 0, point.y - (rect.y + rect.h));
  return Math.hypot(dx, dy);
}

function buildChildIndex(): ReadonlyMap<string, readonly string[]> {
  const seen = new Set<string>();
  const add = (path: string): void => {
    if (inScope(path)) {
      seen.add(path);
    }
  };
  for (const path of regions.keys()) {
    add(path);
  }
  for (const element of Array.from(document.querySelectorAll(`[${PATH_ATTR}]`))) {
    for (const path of pathsOf(element)) {
      add(path);
    }
  }
  const index = new Map<string, string[]>();
  for (const path of seen) {
    if (!isNodePath(path)) {
      continue;
    }
    const parent = parentPath(path) ?? ROOT;
    const list = index.get(parent) ?? [];
    list.push(path);
    index.set(parent, list);
  }
  for (const list of index.values()) {
    list.sort((left, right) => lastIndex(left) - lastIndex(right));
  }
  return index;
}

function isNodePath(path: string): boolean {
  const bar = path.lastIndexOf('|');
  if (path.slice(0, bar + 1) !== activeScope) {
    return false;
  }
  return /^\d+(\.\d+)*$/.test(path.slice(bar + 1));
}

function lastIndex(path: string): number {
  const dot = path.lastIndexOf('.');
  const bar = path.lastIndexOf('|');
  return Number(path.slice(Math.max(dot, bar) + 1));
}

function showCursor(cursor: 'grabbing' | 'not-allowed' | undefined): void {
  const existing = document.getElementById(cursorStyleId);
  if (cursor === undefined) {
    existing?.remove();
    return;
  }
  const style = existing ?? document.createElement('style');
  style.id = cursorStyleId;
  style.textContent = `*, *::before, *::after { cursor: ${cursor} !important; }`;
  if (existing === null) {
    (document.head ?? document.documentElement).append(style);
  }
}
