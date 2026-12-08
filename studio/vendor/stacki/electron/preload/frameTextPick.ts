
import type { CanvasTextTarget } from '../../shared/properties/canvasText';
import { assert } from '../../shared/core/assert';

export interface TextMatchAt {
  readonly kind: 'text';
  readonly target: CanvasTextTarget;
  readonly element: Element;
  readonly nodes: readonly Text[];
}

export interface RefusedWords {
  readonly kind: 'refused';
  readonly key: string;
  readonly scope: string | undefined;
  readonly element: Element;
}

export type Words = TextMatchAt | RefusedWords;

export interface WordsPick {
  readonly kind: Words['kind'];
  readonly key: string;
  readonly scope: string | undefined;
  readonly element: Element;
}

export type PickState =
  | { readonly kind: 'none' }
  | { readonly kind: 'held'; readonly pick: WordsPick }
  | { readonly kind: 'awaiting'; readonly pick: WordsPick; readonly scope: string };

export const NO_PICK: PickState = { kind: 'none' };

export interface PickView {
  readonly typing: Words | undefined;
  readonly keptAmongMarked: (pick: WordsPick) => Words | undefined;
  readonly clickedAnywhere: (pick: WordsPick) => Words | undefined;
  readonly selectsElsewhere: (scope: string) => boolean;
  readonly selectsCopy: (scope: string, element: Element) => boolean;
}

export function pickAfterClick(hit: Words | undefined, selectsCopy: PickView['selectsCopy']): PickState {
  if (hit === undefined) {
    return NO_PICK;
  }
  const pick = pickOf(hit);
  const scope = pick.scope;
  if (scope === undefined || selectsCopy(scope, hit.element)) {
    return { kind: 'held', pick };
  }
  return { kind: 'awaiting', pick, scope };
}

interface Redrawn {
  readonly state: PickState;
  readonly drawn: Words | undefined;
}

function redrawHeld(pick: WordsPick, view: PickView): Redrawn {
  const { scope } = pick;
  if (scope !== undefined && view.selectsElsewhere(scope)) {
    return { state: NO_PICK, drawn: undefined };
  }
  const found = view.keptAmongMarked(pick);
  if (found !== undefined) {
    return { state: { kind: 'held', pick: pickOf(found) }, drawn: found };
  }
  return { state: scope === undefined ? NO_PICK : { kind: 'held', pick }, drawn: undefined };
}

export function pickAfterRedraw(state: PickState, view: PickView): Redrawn {
  if (view.typing !== undefined) {
    return { state: { kind: 'held', pick: pickOf(view.typing) }, drawn: view.typing };
  }
  switch (state.kind) {
    case 'none':
      return { state, drawn: undefined };
    case 'awaiting':
      return view.selectsCopy(state.scope, state.pick.element) ? redrawHeld(state.pick, view) : { state, drawn: view.clickedAnywhere(state.pick) };
    case 'held':
      return redrawHeld(state.pick, view);
    default: {
      const exhaustive: never = state;
      return exhaustive;
    }
  }
}

export function keyOf(words: Words): string {
  return words.kind === 'text' ? words.target.key : words.key;
}

export function scopeOf(words: Words): string | undefined {
  return words.kind === 'text' ? words.target.scope : words.scope;
}

export function pickOf(words: Words): WordsPick {
  return { kind: words.kind, key: keyOf(words), scope: scopeOf(words), element: words.element };
}

export function sameKey(left: string, right: string | undefined): boolean {
  const bare = (key: string) => key.replace(/^cms:\d+:/, '');
  return right !== undefined && bare(left) === bare(right);
}

export function isPickedWords(words: Words, pick: WordsPick): boolean {
  return words.kind === pick.kind && sameKey(keyOf(words), pick.key);
}

export function preferredWords<T extends Words>(current: T | undefined, candidate: T, top: Element | undefined): T {
  if (current === undefined) {
    return candidate;
  }
  const onCurrent = top !== undefined && current.element.contains(top);
  const onCandidate = top !== undefined && candidate.element.contains(top);
  if (onCandidate !== onCurrent) {
    return onCandidate ? candidate : current;
  }
  const preferred = current.element.contains(candidate.element) ? candidate : current;
  assert(preferred === current || preferred === candidate, 'One of the two is preferred');
  return preferred;
}
