import { assert } from '../../shared/core/assert';

export interface Bubble {
  readonly x: number;
  readonly top: number;
  readonly bottom: number;
}
export interface BubblePosition {
  readonly left: number;
  readonly top: number;
  readonly below: boolean;
}

const clamp = (value: number, minimum: number, maximum: number): number => Math.min(Math.max(value, minimum), maximum);

export function richBubblePlace(bubble: Bubble, element: HTMLElement): BubblePosition {
  const width = element.offsetWidth;
  const height = element.offsetHeight;
  assert(width >= 0, 'richBubblePlace: a measured width is never negative');
  const margin = 8;
  const left = clamp(bubble.x, margin + width / 2, window.innerWidth - margin - width / 2);
  const below = bubble.top - height - 10 < 48;
  const top = below ? bubble.bottom + 10 : bubble.top - 10;
  return { left, top, below };
}
