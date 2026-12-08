
import { assert } from '../../../shared/core/assert';
import { CHIP_KIND_ATTRIBUTE, CHIP_KIND_LABEL_ATTRIBUTE } from './chipIcons';
import { CHIP_KINDS, type ChipFacts, type ChipKind, type ChipValue } from './chipKind';
import { CHIP_FACTS_ATTRIBUTE, hostFactOf } from './chipHostFacts';

export interface ChipResolver {
  readonly facts: (text: string, expected: ChipKind | undefined) => ChipFacts;
  readonly name: (kind: ChipKind) => string;
}

export type ChipValueListener = (chip: Element, value: ChipValue) => void;

export const CHIP_SELECTOR = '.expr-chip';
export const CHIP_EXPECT_ATTRIBUTE = 'data-chip-expect';

export const CHIP_DECORATE_MAX = 2000;

export function chipTextOf(chip: Element): string {
  const full = chip.getAttribute('data-full');
  if (full !== null && full !== '') {
    return full;
  }
  const written = chip.getAttribute('data-expr');
  if (written !== null && written !== '') {
    const braced = written.startsWith('{') && written.endsWith('}');
    return braced ? written.slice(1, -1) : written;
  }
  return chip.textContent ?? '';
}

function expectedOf(chip: Element): ChipKind | undefined {
  const holder = chip.closest(`[${CHIP_EXPECT_ATTRIBUTE}]`);
  const value = holder?.getAttribute(CHIP_EXPECT_ATTRIBUTE) ?? '';
  return CHIP_KINDS.find((kind) => kind === value);
}

export function chipFactsOf(chip: Element, resolver: ChipResolver): ChipFacts {
  const text = chipTextOf(chip);
  const hosted = hostFactOf(chip, text);
  if (hosted !== undefined) {
    return { value: hosted.value, source: 'host', tip: hosted.tip };
  }
  return resolver.facts(text, expectedOf(chip));
}

export function decorateChip(chip: Element, resolver: ChipResolver, onValue?: ChipValueListener): ChipKind {
  assert(chip.matches(CHIP_SELECTOR), 'decorateChip: a chip');
  const { value } = chipFactsOf(chip, resolver);
  if (chip.getAttribute(CHIP_KIND_ATTRIBUTE) !== value.kind) {
    chip.setAttribute(CHIP_KIND_ATTRIBUTE, value.kind);
  }
  const label = resolver.name(value.kind);
  if (chip.getAttribute(CHIP_KIND_LABEL_ATTRIBUTE) !== label) {
    chip.setAttribute(CHIP_KIND_LABEL_ATTRIBUTE, label);
  }
  assert(chip.getAttribute(CHIP_KIND_ATTRIBUTE) === value.kind, 'decorateChip: the kind is written');
  onValue?.(chip, value);
  return value.kind;
}

export function decorateWithin(root: Element, resolver: ChipResolver, onValue?: ChipValueListener): number {
  let count = 0;
  if (root.matches(CHIP_SELECTOR)) {
    decorateChip(root, resolver, onValue);
    count++;
  }
  for (const chip of root.querySelectorAll(CHIP_SELECTOR)) {
    if (count < CHIP_DECORATE_MAX) {
      decorateChip(chip, resolver, onValue);
      count++;
    } else {
      break;
    }
  }
  assert(count <= CHIP_DECORATE_MAX + 1, 'decorateWithin: bounded');
  return count;
}

export function watchChips(root: Element, resolver: ChipResolver, onValue?: ChipValueListener): () => void {
  decorateWithin(root, resolver, onValue);
  const view = root.ownerDocument.defaultView;
  assert(view !== null, 'watchChips: the region is in a window');
  const observer = new view.MutationObserver((records) => {
    for (const record of records) {
      if (record.type === 'attributes') {
        const target = record.target;
        if (target instanceof view.Element) {
          if (target.matches(CHIP_SELECTOR)) {
            decorateChip(target, resolver, onValue);
          } else if (target.hasAttribute(CHIP_FACTS_ATTRIBUTE)) {
            decorateWithin(target, resolver, onValue);
          }
        }
      } else {
        for (const node of record.addedNodes) {
          if (node instanceof view.Element) {
            decorateWithin(node, resolver, onValue);
          }
        }
      }
    }
  });
  observer.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-expr', 'data-full', CHIP_FACTS_ATTRIBUTE] });
  return () => observer.disconnect();
}
