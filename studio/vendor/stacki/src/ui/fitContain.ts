import { assert } from '../../shared/core/assert';

interface Size {
  readonly width: number;
  readonly height: number;
}

export function fitContain(frame: Size, box: Size): Size {
  assert(frame.width >= 1, 'fitContain: a frame has a width');
  assert(frame.height >= 1, 'fitContain: a frame has a height');
  const scale = Math.min(box.width / frame.width, box.height / frame.height);
  return { width: Math.max(1, Math.floor(frame.width * scale + 1e-9)), height: Math.max(1, Math.floor(frame.height * scale + 1e-9)) };
}
