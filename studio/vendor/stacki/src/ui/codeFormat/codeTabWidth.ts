import { assert } from '../../../shared/core/assert';
import { CODE_TAB_WIDTH } from '../../../shared/core/indent';

const TAB_WIDTH_MAX = 16;
let tabWidth = CODE_TAB_WIDTH;

export function currentCodeTabWidth(): number {
  return tabWidth;
}

export function setCodeTabWidth(width: number | undefined): void {
  const next = width ?? CODE_TAB_WIDTH;
  assert(Number.isSafeInteger(next), 'setCodeTabWidth: a whole number of columns');
  assert(next >= 1, 'setCodeTabWidth: at least one column');
  assert(next <= TAB_WIDTH_MAX, 'setCodeTabWidth: within the parsed bound');
  tabWidth = next;
}
