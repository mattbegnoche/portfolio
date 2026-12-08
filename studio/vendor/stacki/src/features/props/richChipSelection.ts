import { assert } from '../../../shared/core/assert';
import { isDOMElement } from './richContentModel';

export const CHIP_SELECTED_CLASS = 'is-selected';
const CHIP_SELECTOR = '.expr-chip';

export const RICH_CHIP_LIMITS = {
  dragDistancePxMin: 4,
  chipsMarkedMax: 1024,
} as const satisfies Record<string, number>;

export function markSelectedChips(host: HTMLElement): void {
  const selection = host.ownerDocument.getSelection();
  const range = selection !== null && selection.rangeCount > 0 ? selection.getRangeAt(0) : undefined;
  const chips = host.querySelectorAll(CHIP_SELECTOR);
  const count = Math.min(chips.length, RICH_CHIP_LIMITS.chipsMarkedMax);
  for (let index = 0; index < count; index++) {
    const chip = chips[index];
    assert(chip !== undefined, 'markSelectedChips: a chip at every index below the count');
    const selected = range !== undefined && !range.collapsed && chipInRange(chip, range);
    if (chip.classList.contains(CHIP_SELECTED_CLASS) !== selected) {
      chip.classList.toggle(CHIP_SELECTED_CLASS, selected);
    }
  }
}

function chipInRange(chip: Element, range: Range): boolean {
  const parent = chip.parentNode;
  if (parent === null) {
    return false;
  }
  const index = Array.prototype.indexOf.call(parent.childNodes, chip);
  assert(index >= 0, 'chipInRange: a chip is one of its parent’s children');
  const startsBefore = range.comparePoint(parent, index) >= 0;
  const endsAfter = range.comparePoint(parent, index + 1) <= 0;
  return startsBefore && endsAfter;
}

export interface ChipPressHandlers {
  readonly onClick: (chip: Element) => void;
}

export function richChipPress(event: MouseEvent, host: HTMLElement, handlers: ChipPressHandlers): boolean {
  const NodeType = host.ownerDocument.defaultView?.Node;
  const target = event.target;
  const chip = NodeType !== undefined && target instanceof NodeType ? chipOf(target, host) : undefined;
  if (chip === undefined) {
    return false;
  }
  if (event.button !== 0) {
    return false;
  }
  if (event.shiftKey || event.metaKey || event.ctrlKey || event.altKey) {
    return false;
  }
  if (event.detail > 1) {
    return selectChipByCount(chip, host, event.detail);
  }
  event.preventDefault();
  followPress(event, chip, host, handlers);
  return true;
}

function chipOf(target: Node, host: HTMLElement): Element | undefined {
  const element = isDOMElement(target) ? target : (target.parentElement ?? undefined);
  const chip = element?.closest(CHIP_SELECTOR) ?? undefined;
  return chip !== undefined && host.contains(chip) ? chip : undefined;
}

function selectChipByCount(chip: Element, host: HTMLElement, count: number): boolean {
  assert(count > 1, 'selectChipByCount: a double or triple click');
  const selection = host.ownerDocument.getSelection();
  if (selection === null) {
    return false;
  }
  const range = host.ownerDocument.createRange();
  if (count === 2) {
    range.selectNode(chip);
  } else {
    range.selectNodeContents(host);
  }
  host.focus({ preventScroll: true });
  selection.removeAllRanges();
  selection.addRange(range);
  return true;
}

function followPress(event: MouseEvent, chip: Element, host: HTMLElement, handlers: ChipPressHandlers): void {
  const view = host.ownerDocument.defaultView;
  assert(view !== null, 'followPress: the field is in a window');
  const startX = event.clientX;
  const startY = event.clientY;
  let dragging = false;
  const move = (next: MouseEvent): void => {
    if (!dragging) {
      if (Math.hypot(next.clientX - startX, next.clientY - startY) < RICH_CHIP_LIMITS.dragDistancePxMin) {
        return;
      }
      dragging = true;
      host.focus({ preventScroll: true });
    }
    selectFromChip(chip, host, next.clientX, next.clientY);
  };
  const up = (): void => {
    view.removeEventListener('mousemove', move, true);
    view.removeEventListener('mouseup', up, true);
    if (!dragging) {
      handlers.onClick(chip);
    }
  };
  view.addEventListener('mousemove', move, true);
  view.addEventListener('mouseup', up, true);
}

function selectFromChip(chip: Element, host: HTMLElement, x: number, y: number): void {
  const document = host.ownerDocument;
  const selection = document.getSelection();
  const point = document.caretRangeFromPoint(x, y) ?? undefined;
  if (selection === null || point === undefined) {
    return;
  }
  const focus = editablePoint(point, host, x);
  if (focus === undefined) {
    return;
  }
  const around = document.createRange();
  around.selectNode(chip);
  const forward = around.comparePoint(focus.node, focus.offset) >= 0;
  const anchor = around.cloneRange();
  anchor.collapse(forward);
  selection.setBaseAndExtent(anchor.startContainer, anchor.startOffset, focus.node, focus.offset);
}

function editablePoint(point: Range, host: HTMLElement, x: number): { readonly node: Node; readonly offset: number } | undefined {
  if (!host.contains(point.startContainer)) {
    return undefined;
  }
  const chip = chipOf(point.startContainer, host);
  if (chip === undefined) {
    return { node: point.startContainer, offset: point.startOffset };
  }
  const parent = chip.parentNode;
  assert(parent !== null, 'editablePoint: a chip in the field has a parent');
  const index = Array.prototype.indexOf.call(parent.childNodes, chip);
  const box = chip.getBoundingClientRect();
  const after = x >= box.left + Math.floor(box.width / 2);
  return { node: parent, offset: after ? index + 1 : index };
}
