import { canvasDragged } from './frameInteraction';
import { pathsOf, renderToken } from './frameRegions';

export const IMAGE_ANCESTORS_MAX = 32;
export const IMAGE_PATHS_MAX = 128;
export const IMAGES_MAX = 500;
const OWN_NODES_MAX = 200;
const STACK_MAX = 24;

export function imageOf(target: EventTarget | undefined): HTMLImageElement | undefined {
  if (!(target instanceof Element)) {
    return undefined;
  }
  if (target instanceof HTMLImageElement) {
    return target;
  }
  const picture = target.closest('picture');
  const inside = picture?.querySelector('img');
  return inside instanceof HTMLImageElement ? inside : undefined;
}

const CONTROL_SELECTOR = 'a, button, input, select, textarea, label, summary';

export function imageAtPoint(event: Pick<MouseEvent, 'target' | 'clientX' | 'clientY'>): HTMLImageElement | undefined {
  const direct = imageOf(event.target ?? undefined);
  if (direct !== undefined) {
    return direct;
  }
  const target = event.target;
  if (!(target instanceof Element)) {
    return undefined;
  }
  const control = target.closest(CONTROL_SELECTOR);
  if (wordsAt(event) || (control !== null && holds(control.getBoundingClientRect(), event))) {
    return undefined;
  }
  let best: { readonly image: HTMLImageElement; readonly area: number } | undefined;
  for (const image of Array.from(document.images).slice(0, IMAGES_MAX)) {
    const box = image.getBoundingClientRect();
    if (pathsOf(image).length === 0 || !holds(box, event)) {
      continue;
    }
    const area = box.width * box.height;
    if (best === undefined || area < best.area) {
      best = { image, area };
    }
  }
  return best?.image;
}

function wordsAt(point: Pick<MouseEvent, 'clientX' | 'clientY'>): boolean {
  for (const element of document.elementsFromPoint(point.clientX, point.clientY).slice(0, STACK_MAX)) {
    const children = Array.from(element.childNodes).slice(0, OWN_NODES_MAX);
    for (const node of children) {
      if (node.nodeType !== Node.TEXT_NODE || (node.textContent ?? '').trim() === '') {
        continue;
      }
      const range = document.createRange();
      range.selectNodeContents(node);
      if (Array.from(range.getClientRects()).some((box) => holds(box, point))) {
        return true;
      }
    }
  }
  return false;
}

function holds(box: DOMRect, point: Pick<MouseEvent, 'clientX' | 'clientY'>): boolean {
  return box.width > 0 && box.height > 0 && point.clientX >= box.left && point.clientX <= box.right && point.clientY >= box.top && point.clientY <= box.bottom;
}

export function imagePaths(image: Element): readonly string[] {
  const seen = new Set<string>();
  let element: Element | undefined = image;
  for (let depth = 0; element !== undefined && depth < IMAGE_ANCESTORS_MAX; depth++) {
    for (const path of pathsOf(element)) {
      if (seen.size < IMAGE_PATHS_MAX) {
        seen.add(path);
      }
    }
    element = element.parentElement ?? undefined;
  }
  return [...seen];
}

export function installCanvasImage(post: (message: unknown) => void, selects: () => boolean): void {
  let popupMayBeOpen = false;
  const closePopup = (): void => {
    if (popupMayBeOpen) {
      popupMayBeOpen = false;
      post({ type: 'avb:image-close' });
    }
  };
  window.addEventListener('scroll', closePopup, true);
  window.addEventListener('resize', closePopup);
  window.addEventListener('mousedown', closePopup, true);
  window.addEventListener(
    'dblclick',
    (event: MouseEvent) => {
      if (!selects() || canvasDragged()) {
        return;
      }
      const image = imageAtPoint(event);
      if (image === undefined) {
        return;
      }
      const paths = imagePaths(image);
      if (paths.length === 0) {
        return;
      }
      event.preventDefault();
      event.stopImmediatePropagation();
      popupMayBeOpen = true;
      const box = image.getBoundingClientRect();
      post({ type: 'avb:image-edit', paths, left: Math.max(0, box.left), top: Math.max(0, box.bottom), token: renderToken });
    },
    true,
  );
}
