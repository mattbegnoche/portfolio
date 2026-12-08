
import { useTranslate, useTranslateDescribed } from '../../../lib/i18n/useTranslate';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { assert } from '../../../../shared/core/assert';
import { readInlineStyle } from '../../../../shared/engine/inlineStyle';
import type { StyleDeclaration } from '../../../../shared/engine/intent';
import { findNode, getHost, onHostChange, type HostNode } from '../model/host';
import { writtenValue } from '../model/lengthUnit';
import { componentSource } from '../model/componentSourceCache';
import { componentStyleText, writeComponentStyle } from '../model/componentStyleWrite';
import { readStyleBranches, writeStyleBranch, type StyleBranch } from '../model/inlineBranches';
import {
  INLINE_STYLE_SELECTOR,
  chipInlineStyle,
  inlineChipShown,
  inlineDeclaration,
  inlineEditBase,
  heldUntilTaken,
  inlineStyleOf,
  inlineStyleWrite,
  plainStyleBranch,
  plainStyleCommit,
  selectedBranch,
  type HeldInlineWrite,
  type InlineStyle,
} from '../model/inlineTarget';
import type { ElementSnapshot } from '../model/styleTypes';
import type { InlineResolveInput } from '../model/resolved';
import { usePseudoTarget } from './editorModel';
import type { LiveSetProp, SetProp } from './EditorBasics';
import type { InlineBranchView } from './InlineBranchEditor';
import type { StyleCardProps } from './QueryForms';
import { readableStyleCode, readableStyleText } from '../model/inlineCode';
import { instanceStyleBlock, type InstanceStyleBlock, type StyledInstance } from '../model/componentStyleForwarding';
import { inlineDefault } from '../model/inlineDefault';

export interface InlineChip {
  readonly state: 'editable' | 'code';
  readonly active: boolean;
  readonly onSelect: () => void;
  readonly onDeselect: () => void;
  readonly onClear: (() => void) | undefined;
  readonly lockedReason?: string | undefined;
}

export type InlineCodeView =
  { readonly kind: 'branches'; readonly view: InlineBranchView } | { readonly kind: 'readonly'; readonly code: string; readonly reason: string };

export interface InlinePick {
  readonly nodeId: string;
  readonly target: 'attribute' | 'rule';
}

export function useInlineState() {
  const node = useSelectedHostNode();
  const attribute = node?.props?.['style'];
  const ownStyle = useMemo(() => inlineStyleOf(attribute === undefined ? undefined : { props: { style: attribute } }), [attribute]);
  const [pick, setPick] = useState<InlinePick | undefined>(undefined);
  const [branchKey, setBranchKey] = useState<string | undefined>(undefined);
  const nodeId = node?.id;
  const writable = getHost().setInlineStyle !== undefined;
  const pseudo = usePseudoTarget() !== undefined;
  const instance = node?.kind === 'component';
  if (pick !== undefined && nodeId !== undefined && pick.nodeId !== nodeId && inlineDefault() === 'inline') {
    setPick(undefined);
  }
  return { ownStyle, nodeId, pick, setPick, branchKey, setBranchKey, writable, pseudo, instance };
}

export type InlineState = ReturnType<typeof useInlineState>;

export function chipStyleOf(inline: Pick<InlineState, 'ownStyle' | 'instance'>, snapshot: ElementSnapshot | undefined): InlineStyle {
  const path = inline.instance ? getHost().selectedComponentPath : undefined;
  const text = path === undefined ? undefined : componentSource(path);
  return chipInlineStyle(inline.ownStyle, {
    instance: inline.instance,
    style: snapshot?.attributes['style'],
    component: path === undefined || text === undefined ? undefined : { path, text },
  });
}

export function inlineTargetOf(inline: InlineState, style: InlineStyle): { readonly shown: boolean; readonly active: boolean } {
  const shown = inlineChipShown(style, { writable: inline.writable, pseudo: inline.pseudo }) || startsInline(style, inline);
  const active = shown && inline.nodeId !== undefined && attributePicked(inline, inline.nodeId);
  return { shown, active };
}

function attributePicked(inline: Pick<InlineState, 'pick'>, nodeId: string): boolean {
  if (inline.pick?.nodeId === nodeId) {
    return inline.pick.target === 'attribute';
  }
  return inlineDefault() === 'inline';
}

function startsInline(style: InlineStyle, inline: Pick<InlineState, 'writable' | 'pseudo'>): boolean {
  return style.kind === 'none' && inline.writable && !inline.pseudo && inlineDefault() === 'inline';
}

export function inlineActiveOf(inline: InlineState, snapshot: ElementSnapshot | undefined): boolean {
  return inlineTargetOf(inline, chipStyleOf(inline, snapshot)).active;
}

export function inlineResolveInput(input: {
  readonly style: InlineStyle;
  readonly active: boolean;
  readonly branchKey: string | undefined;
}): InlineResolveInput | undefined {
  const { style, active } = input;
  switch (style.kind) {
    case 'declarations':
      return { declarations: style.declarations, selected: active };
    case 'branched': {
      const declarations = readInlineStyle(selectedBranch(style, input.branchKey).body) ?? [];
      return { declarations, selected: active };
    }
    case 'none':
    case 'code':
      return undefined;
    default: {
      const exhaustive: never = style;
      return exhaustive;
    }
  }
}

export function useInlineCard(
  card: StyleCardProps,
  inline: InlineState,
  panel: {
    readonly deselect: () => void;
    readonly setSaveError: (message: string | undefined) => void;
    readonly showBase: () => void;
  },
): StyleCardProps {
  const translate = useTranslate();
  const translateDescribed = useTranslateDescribed();
  const { nodeId, setPick, branchKey, setBranchKey } = inline;
  const { deselect, setSaveError, showBase } = panel;
  const style = chipStyleOf(inline, card.snapshot);
  const { shown, active } = inlineTargetOf(inline, style);
  const heldRef = useRef<HeldInlineWrite | undefined>(undefined);
  useForgetHeldWrite(heldRef, nodeId);
  const refuse = (message: string): void => setSaveError(message);

  const writeDeclarations = (properties: readonly string[], declaration: StyleDeclaration): void => {
    const host = getHost();
    if (nodeId === undefined || host.setInlineStyle === undefined) {
      return;
    }
    const hostText = attributeText(findNode(host.nodes, nodeId), 'string');
    const outcome = inlineStyleWrite(inlineEditBase(hostText, nodeId, heldRef.current), properties, declaration);
    if (outcome.tag === 'refused') {
      refuse(translateDescribed(outcome));
      return;
    }
    setSaveError(undefined);
    heldRef.current = { nodeId, base: hostText, next: outcome.next };
    host.setInlineStyle(nodeId, outcome.next === undefined ? undefined : { type: 'string', value: outcome.next });
  };

  const writeBranch = (body: (branch: StyleBranch) => string | undefined): void => {
    if (style.kind !== 'branched' || nodeId === undefined) {
      return;
    }
    const current = currentExpression(style, nodeId, heldRef.current);
    const read = current === undefined ? undefined : readStyleBranches(current);
    if (current === undefined || read?.tag !== 'branches') {
      refuse(translate('styleModel.embed.inline.changedShape'));
      return;
    }
    const branch = read.branches.find((entry) => entry.key === selectedBranch(style, branchKey).key);
    const nextBody = branch === undefined ? undefined : body(branch);
    if (branch === undefined || nextBody === undefined) {
      return;
    }
    const written = writeStyleBranch(current, branch, nextBody);
    if (written.tag === 'refused') {
      refuse(translateDescribed(written));
      return;
    }
    setSaveError(undefined);
    writeExpression(style, nodeId, current, written.expression, heldRef, refuse);
  };
  const writeBranchDeclarations = (properties: readonly string[], declaration: StyleDeclaration): void => {
    writeBranch((branch) => {
      const outcome = inlineStyleWrite(branch.body, properties, declaration);
      if (outcome.tag === 'refused') {
        refuse(translateDescribed(outcome));
        return undefined;
      }
      return outcome.next ?? '';
    });
  };
  const write = style.kind === 'branched' ? writeBranchDeclarations : writeDeclarations;

  const select = (): void => {
    if (nodeId === undefined) {
      return;
    }
    deselect();
    if (inlineDefault() !== 'inline') {
      showBase();
    }
    setPick({ nodeId, target: 'attribute' });
    if (!card.cssCodeOpen) {
      card.onToggleCssCode();
    }
  };
  const leave = (): void => {
    if (nodeId !== undefined) {
      setPick({ nodeId, target: 'rule' });
    }
  };
  const clear = (): void => {
    const host = getHost();
    if (nodeId === undefined || host.setInlineStyle === undefined) {
      return;
    }
    heldRef.current = { nodeId, base: attributeText(findNode(host.nodes, nodeId), 'string'), next: undefined };
    leave();
    host.setInlineStyle(nodeId, undefined);
  };
  const lock = designInstanceLock(style, inline, card.snapshot);
  const lockedReason = lock === undefined ? undefined : translate(LOCK_MESSAGES[lock.block], { file: lock.file });
  const chip: InlineChip | undefined = shown ? inlineChipOf(style, { lockedReason, active, onSelect: select, onDeselect: leave, onClear: clear }) : undefined;
  const withChip: StyleCardProps = {
    ...card,
    inline: chip,
    ...(active ? { context: '' } : {}),
    onAddQuery: (query, mode) => {
      leave();
      card.onAddQuery(query, mode);
    },
    onSelectActive: (selector) => {
      leave();
      card.onSelectActive(selector);
    },
    onDeselect: () => {
      leave();
      card.onDeselect();
    },
    onAddSelector: (selector, placement) => {
      leave();
      card.onAddSelector(selector, placement);
    },
    onSelectSelector: (selector, prop) => {
      if (selector === INLINE_STYLE_SELECTOR) {
        select();
        return;
      }
      leave();
      card.onSelectSelector(selector, prop);
    },
  };
  if (!active) {
    return withChip;
  }
  if (lockedReason !== undefined) {
    return readOnlyCard(withChip, shownCode(style), lockedReason);
  }
  if (style.kind === 'code') {
    return readOnlyCard(withChip, style.code, translateDescribed({ message: style.message, messageRef: style.messageRef }));
  }
  const setProp: SetProp = (prop, typed, important) => {
    const value = writtenValue(prop, typed);
    write([prop], value.trim() === '' ? { tag: 'remove' } : inlineDeclaration(value, { important }));
    return 'until-model';
  };
  const writes = {
    setProp,
    onAdd: setProp,
    liveSetProp: ignoreLive,
    clearProp: (prop: string | string[]) => {
      write(Array.isArray(prop) ? prop : [prop], { tag: 'remove' });
      return Promise.resolve();
    },
  };
  if (style.kind === 'declarations') {
    const plain: InlineBranchView = {
      branches: [plainStyleBranch(style.text)],
      selected: plainStyleBranch(style.text),
      onSelect: () => undefined,
      onCommit: (body) => {
        const host = getHost();
        if (nodeId === undefined || host.setInlineStyle === undefined) {
          return;
        }
        const outcome = plainStyleCommit(body);
        if (outcome.tag === 'refused') {
          refuse(translateDescribed(outcome));
          return;
        }
        setSaveError(undefined);
        heldRef.current = { nodeId, base: attributeText(findNode(host.nodes, nodeId), 'string'), next: outcome.next };
        host.setInlineStyle(nodeId, outcome.next === undefined ? undefined : { type: 'string', value: outcome.next });
      },
      writesTo: undefined,
    };
    return { ...withChip, ...writes, sourceNote: undefined, inlineCode: { kind: 'branches', view: plain } };
  }
  if (style.kind === 'none') {
    return { ...withChip, ...writes, sourceNote: undefined };
  }
  if (style.kind !== 'branched') {
    return withChip;
  }
  const view: InlineBranchView = {
    branches: style.branches,
    selected: selectedBranch(style, branchKey),
    onSelect: setBranchKey,
    onCommit: (body) => writeBranch(() => body),
    writesTo: style.source.kind === 'component' ? translate('styleModel.embed.inline.writesTo', { file: style.source.fileName }) : undefined,
  };
  return { ...withChip, ...writes, inlineCode: { kind: 'branches', view } };
}

const LOCK_MESSAGES = {
  drops: 'styleModel.inline.reason.componentDrops',
  overrides: 'styleModel.inline.reason.componentWrites',
} as const satisfies Record<InstanceStyleBlock, string>;

function designInstanceLock(
  style: InlineStyle,
  inline: Pick<InlineState, 'instance' | 'ownStyle'>,
  snapshot: ElementSnapshot | undefined,
): { readonly block: InstanceStyleBlock; readonly file: string } | undefined {
  if (inlineDefault() !== 'inline' || !inline.instance) {
    return undefined;
  }
  const path = getHost().selectedComponentPath;
  if (path === undefined) {
    return undefined;
  }
  const file = path.split(/[\\/]/).pop() ?? path;
  const block = instanceStyleBlock({
    file: path,
    source: componentSource(path),
    own: ownStyleOf(inline.ownStyle),
    rendered: snapshot?.attributes['style'],
  });
  if (block !== undefined) {
    return { block, file };
  }
  const writesComponent = style.kind === 'branched' && style.source.kind === 'component';
  return writesComponent ? { block: 'overrides', file } : undefined;
}

function ownStyleOf(own: InlineStyle): StyledInstance['own'] {
  switch (own.kind) {
    case 'none':
      return { kind: 'none' };
    case 'declarations':
      return { kind: 'string', text: own.text };
    case 'branched':
    case 'code':
      return { kind: 'code' };
    default: {
      const exhaustive: never = own;
      return exhaustive;
    }
  }
}

function inlineChipOf(
  style: InlineStyle,
  chip: Pick<InlineChip, 'lockedReason' | 'active' | 'onSelect' | 'onDeselect'> & { readonly onClear: () => void },
): InlineChip {
  const locked = chip.lockedReason !== undefined;
  const editable = !locked && (style.kind === 'declarations' || style.kind === 'none');
  const clearable = !locked && style.kind === 'declarations' && style.declarations.length > 0;
  return { ...chip, state: editable ? 'editable' : 'code', onClear: clearable ? chip.onClear : undefined };
}

function shownCode(style: InlineStyle): string {
  switch (style.kind) {
    case 'code':
      return style.code;
    case 'branched':
      return readableStyleCode(style.expression);
    case 'declarations':
      return readableStyleText(style.text);
    case 'none':
      return readableStyleText('');
    default: {
      const exhaustive: never = style;
      return exhaustive;
    }
  }
}

function readOnlyCard(card: StyleCardProps, code: string, reason: string): StyleCardProps {
  return {
    ...card,
    inlineCode: { kind: 'readonly', code, reason },
    setProp: ignoreWrite,
    onAdd: ignoreAdd,
    liveSetProp: ignoreLive,
    clearProp: () => Promise.resolve(),
  };
}

const ignoreWrite: SetProp = () => undefined;
const ignoreAdd = (): void => undefined;
const ignoreLive: LiveSetProp = () => undefined;

function currentExpression(style: Extract<InlineStyle, { kind: 'branched' }>, nodeId: string, held: HeldInlineWrite | undefined): string | undefined {
  const source = style.source;
  switch (source.kind) {
    case 'node': {
      const hostText = attributeText(findNode(getHost().nodes, nodeId), 'expr');
      return inlineEditBase(hostText, nodeId, held);
    }
    case 'component': {
      const text = componentSource(source.path) ?? source.text;
      const span = text.slice(source.start, source.end);
      return span === style.expression || text === source.text ? span : undefined;
    }
    default: {
      const exhaustive: never = source;
      return exhaustive;
    }
  }
}

function writeExpression(
  style: Extract<InlineStyle, { kind: 'branched' }>,
  nodeId: string,
  current: string,
  next: string,
  heldRef: { current: HeldInlineWrite | undefined },
  refuse: (message: string) => void,
): void {
  const source = style.source;
  switch (source.kind) {
    case 'node': {
      const host = getHost();
      assert(host.setInlineStyle !== undefined, 'writeExpression: a node expression is shown only where the host writes');
      heldRef.current = { nodeId, base: attributeText(findNode(host.nodes, nodeId), 'expr'), next };
      host.setInlineStyle(nodeId, { type: 'expr', value: next });
      return;
    }
    case 'component': {
      const before = componentSource(source.path) ?? source.text;
      assert(before.slice(source.start, source.end) === current, 'writeExpression: the expression is where the file says');
      const after = componentStyleText({ text: before, start: source.start, end: source.end }, next);
      void writeComponentStyle(source.path, source.fileName, { before, after }).catch((error: unknown) => refuse(String(error)));
      return;
    }
    default: {
      const exhaustive: never = source;
      return exhaustive;
    }
  }
}

function attributeText(node: HostNode | undefined, type: 'string' | 'expr'): string | undefined {
  const attribute = node?.props?.['style'];
  if (attribute?.type !== type) {
    return undefined;
  }
  return attribute.value;
}

function useForgetHeldWrite(heldRef: { current: HeldInlineWrite | undefined }, nodeId: string | undefined): void {
  useEffect(() => {
    if (heldRef.current !== undefined && heldRef.current.nodeId !== nodeId) {
      heldRef.current = undefined;
    }
  }, [heldRef, nodeId]);
  useEffect(() => {
    const forgetTaken = (): void => {
      const held = heldRef.current;
      if (held === undefined) {
        return;
      }
      const node = findNode(getHost().nodes, held.nodeId);
      heldRef.current = heldUntilTaken(held, [attributeText(node, 'string'), attributeText(node, 'expr')]);
      assert(heldRef.current === undefined || heldRef.current === held, 'useForgetHeldWrite: a hold is kept or dropped, never changed');
    };
    return onHostChange(forgetTaken);
  }, [heldRef]);
}

function useSelectedHostNode(): HostNode | undefined {
  return useSyncExternalStore(onHostChange, readSelectedNode);
}

function readSelectedNode(): HostNode | undefined {
  const host = getHost();
  return host.selectedId === undefined ? undefined : findNode(host.nodes, host.selectedId);
}
