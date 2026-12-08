import { StateEffect, StateField, type EditorState, type Extension } from '@codemirror/state';
import { Decoration, EditorView, type DecorationSet } from '@codemirror/view';
import { assert } from '../../shared/core/assert';

export const REVEAL_FLASH_MS = 1600;

export const REVEAL_FLASH_CLASSES = { fade: 'cm-reveal-flash', still: 'cm-reveal-still' } as const;

export type RevealMotion = keyof typeof REVEAL_FLASH_CLASSES;

interface Band {
  readonly line: number;
  readonly lineLast: number;
  readonly motion: RevealMotion;
}

const flashEffect = StateEffect.define<Band | undefined>();

export function revealFlashLines(state: EditorState, line: number, lineLast: number, motion: RevealMotion = 'fade'): DecorationSet {
  assert(Number.isSafeInteger(line), 'A revealed line is a whole number');
  assert(line >= 1, 'A revealed line is 1-based');
  assert(lineLast >= line, 'A revealed range ends on or after its first line');
  const decoration = Decoration.line({ class: REVEAL_FLASH_CLASSES[motion] });
  const first = Math.min(line, state.doc.lines);
  const last = Math.min(lineLast, state.doc.lines);
  const ranges = [];
  for (let current = first; current <= last; current += 1) {
    ranges.push(decoration.range(state.doc.line(current).from));
  }
  assert(ranges.length <= state.doc.lines, 'A band covers at most the whole document');
  return Decoration.set(ranges);
}

const flashField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update: (decorations, transaction) => {
    const effect = transaction.effects.find((each) => each.is(flashEffect));
    if (effect !== undefined) {
      return effect.value === undefined ? Decoration.none : revealFlashLines(transaction.state, effect.value.line, effect.value.lineLast, effect.value.motion);
    }
    return transaction.docChanged ? Decoration.none : decorations;
  },
  provide: (field) => EditorView.decorations.from(field),
});

const BAND_FILL = 'color-mix(in srgb, var(--accent, #0099ff) 30%, transparent)';

const flashTheme = EditorView.theme({
  [`.${REVEAL_FLASH_CLASSES.fade}`]: { animation: `cm-reveal-flash ${REVEAL_FLASH_MS}ms ease-out forwards` },
  [`.${REVEAL_FLASH_CLASSES.still}`]: { backgroundColor: BAND_FILL },
  '@keyframes cm-reveal-flash': {
    '0%': { backgroundColor: BAND_FILL },
    '40%': { backgroundColor: BAND_FILL },
    '100%': { backgroundColor: 'transparent' },
  },
});

export function revealFlash(): Extension {
  return [flashField, flashTheme];
}

export interface RevealTarget {
  readonly line: number;
  readonly lineLast: number | undefined;
  readonly column: number | undefined;
}

export function revealOffset(state: EditorState, target: Pick<RevealTarget, 'line' | 'column'>): number {
  assert(Number.isSafeInteger(target.line), 'revealOffset: a line is a whole number');
  assert(target.column === undefined || Number.isSafeInteger(target.column), 'revealOffset: a column is a whole number');
  const line = state.doc.line(Math.max(1, Math.min(target.line, state.doc.lines)));
  const indent = /^\s*/.exec(line.text)?.[0].length ?? 0;
  const column = target.column === undefined ? indent + 1 : Math.max(1, target.column);
  const offset = line.from + Math.min(column - 1, line.length);
  assert(offset >= line.from, 'revealOffset: the cursor is on its line');
  assert(offset <= line.to, 'revealOffset: the cursor is not past its line');
  return offset;
}

function prefersReducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

export function revealCode(view: EditorView, target: RevealTarget): () => void {
  const offset = revealOffset(view.state, target);
  const line = view.state.doc.lineAt(offset).number;
  const lineLast = Math.max(line, Math.min(target.lineLast ?? target.line, view.state.doc.lines));
  assert(lineLast >= line, 'revealCode: the band ends on or after its first line');
  view.dispatch({
    selection: { anchor: offset },
    effects: flashEffect.of({ line, lineLast, motion: prefersReducedMotion() ? 'still' : 'fade' }),
  });
  view.contentDOM.focus({ preventScroll: true });
  const scroll = (): void => {
    const first = Math.min(line, view.state.doc.lines);
    const last = Math.min(lineLast, view.state.doc.lines);
    const scroller = view.scrollDOM;
    scroller.scrollTop = revealScrollTop(scrollerGeometry(view, { first, last }));
  };
  scroll();
  let frame = window.requestAnimationFrame(() => {
    frame = window.requestAnimationFrame(scroll);
  });
  const timer = window.setTimeout(() => view.dispatch({ effects: flashEffect.of(undefined) }), REVEAL_FLASH_MS);
  return () => {
    window.cancelAnimationFrame(frame);
    window.clearTimeout(timer);
  };
}

export interface RevealGeometry {
  readonly rangeTop: number;
  readonly rangeBottom: number;
  readonly viewHeight: number;
  readonly scrollTopMax: number;
}

const REVEAL_MARGIN_PX = 24;

export function revealScrollTop(geometry: RevealGeometry): number {
  const { rangeTop, rangeBottom, viewHeight, scrollTopMax } = geometry;
  assert(rangeBottom >= rangeTop, 'revealScrollTop: a range ends on or below its start');
  assert(viewHeight >= 0, 'revealScrollTop: a view has no negative height');
  const height = rangeBottom - rangeTop;
  const fits = height + REVEAL_MARGIN_PX * 2 <= viewHeight;
  const wanted = fits ? rangeTop - Math.floor((viewHeight - height) / 2) : rangeTop - REVEAL_MARGIN_PX;
  const top = Math.max(0, Math.min(wanted, Math.max(0, scrollTopMax)));
  assert(top >= 0, 'revealScrollTop: a scroll offset is not negative');
  return top;
}

function scrollerGeometry(view: EditorView, lines: { readonly first: number; readonly last: number }): RevealGeometry {
  const scroller = view.scrollDOM;
  const documentOffset = view.documentTop - scroller.getBoundingClientRect().top + scroller.scrollTop;
  const first = view.lineBlockAt(view.state.doc.line(lines.first).from);
  const last = view.lineBlockAt(view.state.doc.line(lines.last).from);
  return {
    rangeTop: documentOffset + first.top,
    rangeBottom: documentOffset + Math.max(first.bottom, last.bottom),
    viewHeight: scroller.clientHeight,
    scrollTopMax: scroller.scrollHeight - scroller.clientHeight,
  };
}
