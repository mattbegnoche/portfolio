
import type { CanvasTextBlocked, CanvasTextCatalog, CanvasTextTarget } from '../../shared/properties/canvasText';
import { assert } from '../../shared/core/assert';
import { ownershipOf, type Ownership } from '../../shared/properties/outlineOwnership';
import { isEditableThroughProps, textReach } from '../../shared/properties/closedComponentReach';
import { copyNodesOf, elementsWithPath, pathsOf, runsOf } from './frameRegions';
import { inlineTextRuns } from './inlineText';
import { ownClasses } from './frameMeasure';
import { elementsAt, inCopy, matchCanvasText } from './frameTextMatch';
import { pointOnWords } from './frameTextSelection';
import {
  NO_PICK,
  isPickedWords,
  keyOf,
  pickAfterClick,
  pickAfterRedraw,
  preferredWords,
  sameKey,
  scopeOf,
  type PickState,
  type RefusedWords,
  type TextMatchAt,
  type Words,
  type WordsPick,
} from './frameTextPick';

const MATCHES_MAX = 200;
const OWN_TEXT_NODES_MAX = 64;

interface MarkSource {
  readonly catalog: () => CanvasTextCatalog | undefined;
  readonly editing: () => string | undefined;
  readonly editingElement: () => Element | undefined;
  readonly focus: () => ReadonlySet<string>;
  readonly focusCopy: () => number | undefined;
  readonly visible: () => boolean;
  readonly post: (message: unknown) => void;
}

export function installTextMarks(source: MarkSource): () => void {
  const layer = document.createElement('div');
  layer.setAttribute('data-avb-text-marks', '');
  layer.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483646;contain:strict;';
  let frame = 0;
  let pointer: { readonly x: number; readonly y: number } | undefined;
  let held = false;
  let pick: PickState = NO_PICK;
  let reported = '';
  const draw = () => {
    frame = 0;
    const shown = markedNow(source);
    const editing = source.editing();
    const typing = shown.find(({ target }) => sameKey(target.key, editing));
    const readOnly = refusedNow(source);
    const redrawn = pickAfterRedraw(pick, {
      typing,
      keptAmongMarked: (picked) => keptPick([...shown, ...readOnly], picked),
      clickedAnywhere: (picked) => wordsClicked(source.catalog(), picked),
      selectsElsewhere: (scope) => source.focus().size > 0 && !source.focus().has(scope),
      selectsCopy: (scope, element) => isSelected(source, scope, element),
    });
    pick = redrawn.state;
    const kept = redrawn.drawn;
    const at = held ? undefined : pointer;
    const marked = at ? markedUnder(shown, at) : undefined;
    const hover = marked ?? (at ? hoverBeforeSelect(source, at) : undefined);
    const refused = at && hover === undefined ? refusedAt(source, at) : undefined;
    if (!layer.isConnected) {
      document.documentElement.appendChild(layer);
    }
    layer.replaceChildren(
      ...[...shown, ...readOnly]
        .filter((words) => !sameWords(words, hover) && !sameWords(words, refused) && !sameWords(words, kept))
        .map((words) => dashedMark(boxOf(words))),
    );
    const message = { type: 'avb:text-marks', hover: report(refused ?? hover), picked: report(kept) };
    const text = JSON.stringify(message);
    if (text !== reported) {
      reported = text;
      source.post(message);
    }
  };
  const schedule = () => {
    if (!frame) {
      frame = requestAnimationFrame(draw);
    }
  };
  window.addEventListener('pointermove', (event) => {
    pointer = { x: event.clientX, y: event.clientY };
    held = event.buttons !== 0;
    schedule();
  });
  window.addEventListener('pointerup', () => {
    held = false;
    schedule();
  });
  window.addEventListener('pointerout', (event) => {
    if (event.relatedTarget === null) {
      pointer = undefined;
      schedule();
    }
  });
  window.addEventListener(
    'click',
    (event) => {
      const hit = wordsToPick(source, { x: event.clientX, y: event.clientY });
      pick = pickAfterClick(hit, (scope, element) => isSelected(source, scope, element));
      schedule();
    },
    true,
  );
  window.addEventListener('scroll', schedule, true);
  window.addEventListener('resize', schedule);
  document.addEventListener('avb:morphed', schedule);
  return schedule;
}

function markedNow(source: MarkSource): TextMatchAt[] {
  const focus = source.focus();
  if (!source.visible()) {
    return [];
  }
  const editing = source.editing();
  const element = source.editingElement();
  const typed = source.catalog()?.targets.find((target) => sameKey(target.key, editing));
  const typing = typed && element ? [{ kind: 'text' as const, target: typed, element, nodes: [] }] : [];
  const others = matchesWhere(source.catalog(), (target) => marked(target, focus) && !sameKey(target.key, editing), selectedCopy(source));
  return [...typing, ...others].filter((match) => !isInstanceRoot(match.element, match.target.scope) || drawnAsRun(match));
}

function selectedCopy(source: MarkSource): (element: Element, scope: string | undefined) => boolean {
  const copies = new Map<string, readonly Node[] | undefined>();
  return (element, scope) => {
    if (scope === undefined) {
      return true;
    }
    if (!copies.has(scope)) {
      copies.set(scope, copyNodesOf(scope, source.focusCopy()));
    }
    const nodes = copies.get(scope);
    return nodes === undefined || nodes.some((node) => node === element || node.contains(element));
  };
}

function isSelected(source: MarkSource, scope: string, element: Element): boolean {
  return source.focus().has(scope) && selectedCopy(source)(element, scope);
}

function markedUnder(shown: readonly TextMatchAt[], at: { readonly x: number; readonly y: number }): TextMatchAt | undefined {
  const top = elementsAt(at.x, at.y)[0];
  let best: TextMatchAt | undefined;
  for (const match of shown) {
    if (drawnUnder(match, at, top) && reachable(match, at)) {
      best = preferredWords(best, match, top);
    }
  }
  return best;
}

function drawnUnder(match: TextMatchAt, at: { readonly x: number; readonly y: number }, top: Element | undefined): boolean {
  return holds(wordsBox(match), at) || spilledUnder(match.element, match.nodes, at, top);
}

function spilledUnder(element: Element, nodes: readonly Text[], at: { readonly x: number; readonly y: number }, top: Element | undefined): boolean {
  return top !== undefined && element.contains(top) && pointOnWords(nodes, at.x, at.y);
}

function wordsToPick(source: MarkSource, at: { readonly x: number; readonly y: number }): Words | undefined {
  const editable = markedUnder(markedNow(source), at) ?? hoverBeforeSelect(source, at);
  if (editable !== undefined) {
    return editable;
  }
  const catalog = source.visible() ? source.catalog() : undefined;
  const readOnly = catalog === undefined ? undefined : refusedUnder(catalog, at);
  return readOnly === undefined || isInstanceRoot(readOnly.element, readOnly.scope) ? undefined : readOnly;
}

function keptPick(shown: readonly Words[], picked: WordsPick): Words | undefined {
  const same = shown.filter((words) => isPickedWords(words, picked));
  const kept = same.find(({ element }) => element === picked.element) ?? same[0] ?? sameElementSegment(shown, picked);
  if (kept?.kind === 'refused' && isInstanceRoot(kept.element, kept.scope)) {
    return undefined;
  }
  return kept;
}

function sameElementSegment(shown: readonly Words[], picked: WordsPick): Words | undefined {
  const found = shown.find((words) => words.kind === picked.kind && words.element === picked.element && segmentBase(keyOf(words)) === segmentBase(picked.key));
  assert(found === undefined || found.element === picked.element, 'A segment kept is on the element clicked');
  return found;
}

function segmentBase(key: string): string {
  return key.replace(/#\d+$/, '');
}

function wordsClicked(catalog: CanvasTextCatalog | undefined, clicked: WordsPick): Words | undefined {
  if (clicked.kind === 'text') {
    return matchesWhere(
      catalog,
      (target) => sameKey(target.key, clicked.key),
      (element) => element === clicked.element,
    )[0];
  }
  const entry = catalog?.blocked?.find((blocked) => sameKey(blocked.key, clicked.key));
  const printed = entry !== undefined && blockedElements(entry, (element) => element === clicked.element).length > 0;
  return printed ? refusedWords(entry, clicked.element) : undefined;
}

function sameWords(words: Words, other: Words | undefined): boolean {
  return other !== undefined && other.element === words.element && other.kind === words.kind;
}

function refusedWords(entry: CanvasTextBlocked, element: Element): RefusedWords {
  return { kind: 'refused', key: entry.key, scope: entry.scope, element };
}

function reachable(words: Words, at: { readonly x: number; readonly y: number }): boolean {
  if (typeof document.elementsFromPoint !== 'function' && typeof document.elementFromPoint !== 'function') {
    return true;
  }
  const top = elementsAt(at.x, at.y)[0];
  if (top === undefined) {
    return false;
  }
  if (words.element.contains(top)) {
    return true;
  }
  const scope = scopeOf(words);
  return scope !== undefined && insideScope(top, scope);
}

function hoverBeforeSelect(source: MarkSource, at: { readonly x: number; readonly y: number }): TextMatchAt | undefined {
  const catalog = source.catalog();
  if (!catalog || !source.visible()) {
    return undefined;
  }
  const ancestors = ancestorPaths(at);
  if (ancestors.size === 0) {
    return undefined;
  }
  const top = elementsAt(at.x, at.y)[0];
  let best: TextMatchAt | undefined;
  for (const target of catalog.targets) {
    if (target.from === undefined || target.scope === undefined || !ancestors.has(target.scope) || !ancestors.has(target.parent)) {
      continue;
    }
    if (!isEditableThroughProps(textReach({ loaded: true, covering: target }))) {
      continue;
    }
    for (const match of matchesWhere(catalog, (candidate) => candidate === target)) {
      if (pathsOf(match.element).includes(target.scope) && !drawnAsRun(match)) {
        continue;
      }
      if (!drawnUnder(match, at, top) || !reachable(match, at)) {
        continue;
      }
      best = preferredWords(best, match, top);
    }
  }
  return best;
}

function refusedAt(source: MarkSource, at: { readonly x: number; readonly y: number }): RefusedWords | undefined {
  const catalog = source.catalog();
  if (!catalog || !source.visible()) {
    return undefined;
  }
  const inCopy = selectedCopy(source);
  const focus = source.focus();
  return refusedUnder(catalog, at, (element, scope) => scope === undefined || !focus.has(scope) || inCopy(element, scope));
}

export function refusedUnder(
  catalog: CanvasTextCatalog,
  at: { readonly x: number; readonly y: number },
  accept: (element: Element, scope: string | undefined) => boolean = () => true,
): RefusedWords | undefined {
  assert(isEditableThroughProps(textReach({ loaded: true, covering: { from: 'prop' } })), 'Text a prop prints is the instance’s to change');
  const top = elementsAt(at.x, at.y)[0];
  let best: RefusedWords | undefined;
  for (const entry of (catalog.blocked ?? []).filter(isPropBlocked)) {
    for (const element of blockedElements(entry, (candidate) => accept(candidate, entry.scope))) {
      const words = refusedWords(entry, element);
      const drawn = holds(element.getBoundingClientRect(), at) || spilledUnder(element, ownText(element), at, top);
      if (drawn && reachable(words, at)) {
        best = preferredWords(best, words, top);
      }
    }
  }
  return best;
}

function isPropBlocked(entry: CanvasTextBlocked): boolean {
  return /(^|:)prop:/.test(entry.key);
}

function blockedElements(entry: CanvasTextBlocked, accept: (element: Element) => boolean = () => true): Element[] {
  const found: Element[] = [];
  const runs = [...(runsOf(entry.path) ?? []), ...inlineTextRuns(entry.path)];
  for (const run of runs) {
    if (found.length >= MATCHES_MAX) {
      break;
    }
    const element = run[0]?.parentElement;
    if (
      element &&
      accept(element) &&
      inCopy(entry.copy, element) &&
      element.getBoundingClientRect().width > 0 &&
      run.every((node) => node.parentElement === element) &&
      (entry.scope === undefined || insideScope(element, entry.scope)) &&
      !found.includes(element)
    ) {
      found.push(element);
    }
  }
  if (found.length === 0) {
    found.push(...elementsNamed(entry, accept));
  }
  assert(found.length <= MATCHES_MAX, 'Blocked marks stay within their bound');
  return found;
}

function elementsNamed(entry: CanvasTextBlocked, accept: (element: Element) => boolean): Element[] {
  const named = elementsWithPath(entry.path).filter(
    (element) =>
      accept(element) &&
      inCopy(entry.copy, element) &&
      element.getBoundingClientRect().width > 0 &&
      (entry.scope === undefined || insideScope(element, entry.scope)),
  );
  const outermost = named.filter((element) => !named.some((other) => other !== element && other.contains(element)));
  assert(outermost.length <= named.length, 'elementsNamed: the outermost are among the named');
  return outermost.slice(0, MATCHES_MAX);
}

function refusedNow(source: MarkSource): RefusedWords[] {
  const catalog = source.catalog();
  if (!catalog?.blocked || !source.visible()) {
    return [];
  }
  const focus = source.focus();
  const inSelectedCopy = selectedCopy(source);
  const found: RefusedWords[] = [];
  for (const entry of catalog.blocked.filter(isPropBlocked)) {
    if (entry.scope === undefined || !focus.has(entry.scope)) {
      continue;
    }
    const scope = entry.scope;
    for (const element of blockedElements(entry, (candidate) => inSelectedCopy(candidate, scope))) {
      if (found.length < MATCHES_MAX) {
        found.push(refusedWords(entry, element));
      }
    }
  }
  return found;
}

function ancestorPaths(at: { readonly x: number; readonly y: number }): Set<string> {
  const paths = new Set<string>();
  for (const start of elementsAt(at.x, at.y)) {
    let element: Element | undefined = start;
    for (let depth = 0; element && depth < 64; depth++) {
      for (const path of pathsOf(element)) {
        paths.add(path);
      }
      element = element.parentElement ?? undefined;
    }
  }
  return paths;
}

function ownText(element: Element): readonly Text[] {
  return Array.from(element.childNodes)
    .slice(0, OWN_TEXT_NODES_MAX)
    .filter((node): node is Text => node instanceof Text);
}

function isInstanceRoot(element: Element, scope: string | undefined): boolean {
  if (scope === undefined || !pathsOf(element).includes(scope)) {
    return false;
  }
  let ancestor = element.parentElement;
  for (let depth = 0; ancestor && depth < 64; depth++) {
    if (pathsOf(ancestor).includes(scope)) {
      return false;
    }
    ancestor = ancestor.parentElement;
  }
  return true;
}

function dashedMark(box: DOMRect): HTMLElement {
  const mark = document.createElement('div');
  mark.style.cssText =
    `position:absolute;left:${box.left}px;top:${box.top}px;` +
    `width:${box.width}px;height:${box.height}px;` +
    'border:1px dashed #30c158;border-radius:2px;box-sizing:border-box;';
  return mark;
}

function report(words: Words | undefined) {
  if (!words) {
    return undefined;
  }
  const box = boxOf(words);
  const scope = scopeOf(words);
  return {
    x: box.left,
    y: box.top,
    w: box.width,
    h: box.height,
    ...labelOf(words.element),
    ...(scope === undefined ? {} : { scope }),
    ...propField(keyOf(words)),
    ...(words.kind === 'refused' ? { kind: 'refused', owner: 'component' } : { owner: ownerOfWords(words) }),
  };
}

const PROP_KEY = /(?:^|:)prop:[^:]+:([A-Za-z_$][\w$-]{0,127}):/;
function propField(key: string): { readonly prop?: string } {
  const name = PROP_KEY.exec(key)?.[1];
  return name === undefined ? {} : { prop: name };
}

function boxOf(words: Words): DOMRect {
  return words.kind === 'text' ? wordsBox(words) : words.element.getBoundingClientRect();
}

function labelOf(element: Element): { readonly label: string; readonly kind: string } {
  const paths = pathsOf(element).filter((path) => path.lastIndexOf('|') > 0);
  const files = new Set(paths.map((path) => path.slice(0, path.lastIndexOf('|'))));
  const rootPath = paths.find((path) => /^\d+$/.test(path.slice(path.lastIndexOf('|') + 1)));
  if (rootPath !== undefined && files.size > 1) {
    const owner = rootPath.slice(0, rootPath.lastIndexOf('|'));
    return { label: owner.slice(owner.lastIndexOf('/') + 1).replace(/\.astro$/, ''), kind: 'component' };
  }
  const firstClass = ownClasses(element).find((name) => !name.startsWith('astro-'));
  return { label: firstClass === undefined ? element.localName : `.${firstClass}`, kind: 'text' };
}

function matchesWhere(
  catalog: CanvasTextCatalog | undefined,
  accept: (target: CanvasTextTarget) => boolean,
  within: (element: Element, scope: string | undefined) => boolean = () => true,
): TextMatchAt[] {
  const found: TextMatchAt[] = [];
  const seen = new Set<Element>();
  for (const target of catalog?.targets ?? []) {
    if (!accept(target)) {
      continue;
    }
    for (const parent of elementsWithPath(target.parent)) {
      if (found.length >= MATCHES_MAX) {
        return found;
      }
      if (!withinScope(parent, target)) {
        continue;
      }
      const match = matchCanvasText(target, wordsIn(parent, target) ?? parent);
      const element = match?.element;
      if (!element || seen.has(element) || !hasBox(element) || !within(element, target.scope)) {
        continue;
      }
      seen.add(element);
      found.push({ kind: 'text', target, element, nodes: match.nodes });
    }
  }
  assert(found.length <= MATCHES_MAX, 'Marked text stays within its bound');
  return found;
}

function wordsIn(parent: Element, target: CanvasTextTarget): Element | undefined {
  const words = folded(target.value);
  const walker = document.createTreeWalker(parent, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  for (let count = 0; node && count < 2_000; count++) {
    if (folded(node.textContent ?? '') === words) {
      return node.parentElement ?? undefined;
    }
    node = walker.nextNode();
  }
  return undefined;
}

function folded(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function framesWords(match: TextMatchAt): boolean {
  if (match.nodes.length === 0 || !isInstanceRoot(match.element, match.target.scope)) {
    return false;
  }
  assert(
    match.nodes.every((node) => match.element.contains(node)),
    'The words of a match lie inside its element',
  );
  const view = match.element.ownerDocument.defaultView;
  if (view === null) {
    return false;
  }
  const style = view.getComputedStyle(match.element);
  return FRAME_SIDES.some((side) => cssLength(style.getPropertyValue(`padding-${side}`)) > 0 || cssLength(style.getPropertyValue(`border-${side}-width`)) > 0);
}

function drawnAsRun(match: TextMatchAt): boolean {
  return match.nodes.length > 0 && (pageWrote(match) || framesWords(match));
}

function pageWrote(match: TextMatchAt): boolean {
  const first = match.nodes[0];
  if (match.target.from !== 'slot' || first === undefined) {
    return false;
  }
  return (runsOf(match.target.path) ?? []).some((run) => run.includes(first));
}

function ownerOfWords(match: TextMatchAt): Ownership {
  return pageWrote(match) ? 'slot' : ownershipOf(pathsOf(match.element));
}

const FRAME_SIDES = ['top', 'right', 'bottom', 'left'] as const;

function cssLength(value: string): number {
  const pixels = Number.parseFloat(value);
  return Number.isFinite(pixels) ? pixels : 0;
}

function wordsBox(match: TextMatchAt): DOMRect {
  const first = match.nodes[0];
  const last = match.nodes.at(-1);
  if (first === undefined || last === undefined || !drawnAsRun(match)) {
    return match.element.getBoundingClientRect();
  }
  const range = document.createRange();
  range.setStartBefore(first);
  range.setEndAfter(last);
  const box = range.getBoundingClientRect();
  assert(Number.isFinite(box.width), 'The words have a measurable box');
  return box;
}

function hasBox(element: Element): boolean {
  const box = element.getBoundingClientRect();
  return box.width > 0 && box.height > 0;
}

function holds(box: DOMRect, point: { readonly x: number; readonly y: number }): boolean {
  return point.x >= box.left && point.x <= box.right && point.y >= box.top && point.y <= box.bottom;
}

export function marked(target: CanvasTextTarget, focus: ReadonlySet<string>): boolean {
  if (target.from === undefined || target.scope === undefined) {
    return false;
  }
  return focus.has(target.scope);
}

export function withinScope(element: Element, target: CanvasTextTarget): boolean {
  return target.scope === undefined || insideScope(element, target.scope);
}

function insideScope(element: Element, scope: string): boolean {
  let ancestor: Element | undefined = element;
  for (let depth = 0; ancestor && depth < 64; depth++) {
    if (pathsOf(ancestor).includes(scope)) {
      return true;
    }
    ancestor = ancestor.parentElement ?? undefined;
  }
  return false;
}
