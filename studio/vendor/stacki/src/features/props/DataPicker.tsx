import { useCodeAccess } from '../../ui/CodeAccess';
import { CodeInline } from '../../ui/CodeBlock';
import React, { createContext, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { assert } from '../../../shared/core/assert';
import { LIMITS } from '../../../shared/core/limits';
import { ContentCollectionIcon } from '../../ui/ElementIcons';
import { ChevronRightIcon, ChevronLeftIcon, CmsIcon, ElementComponentIcon, FileIcon, CodeIcon, GearIcon, FrontmatterVariableIcon } from '../../ui/Icons';
import { pathSteps, previewText, treeKindLabel } from '../../editor/dataSample';
import type { TypedMessageRef, Translator } from '../../../shared/properties/i18n/messageRef';
import { useTranslate, useTranslateRef } from '../../lib/i18n/useTranslate';
import {
  entryPageOf,
  entryPath,
  dataFileOfSection,
  isComponentSection,
  PROJECT_DATA_SECTION,
  sectionHeads,
  missingLabel,
  pagesOfPath,
  settingsKeyOf,
  shownEntryRows,
  steppedEntryIndex,
  type DataOrigin,
  type EntryPages,
} from './dataPickerModel';
import {
  DataSearch,
  DataSection,
  DataSubsection,
  DataTreeRow,
  ItemNavigation,
  PreviewValue,
  dataRowIndentPx,
  type DataRowTone,
  type ItemPosition,
} from '../../ui/DataTree';
import type { PropSettingsOffer } from './newPropModel';
import type { MessageKey } from '../../../shared/properties/i18n/messageRef';
import { CHIP_KIND_ICONS } from '../../ui/chipKind/chipIcons';
import { isDecisive, type ChipKind } from '../../ui/chipKind/chipKind';
import { chipKindWords } from '../../ui/chipKind/chipKindWords';
import { chipValueOfNode } from '../../ui/chipKind/chipScope';
import { useAssetEntries } from '../../ui/AssetField';
import { ImportedImageContext, ImportedThumb, type ImportedImageSite } from '../../ui/importedImage';
import { IMPORT_PICTURE_ROWS_MAX, rowMayDrawPicture } from '../../ui/importedImagePicture';
import { revealPathOf } from './dataPickerReveal';
import { imageAddressSpec } from './dataPickerImages';
import type { FrontmatterPart } from '../../editor/dataParts';
import { PROJECT_FILES_GROUP, foldKeysOf, orderFrontmatterParts, partContext, partHeading, rootCountOf, slotOf, startOpenKeys } from './dataPickerParts';
import type { ImportNeed } from '../../editor/dataSample';
import type { PickNeed } from '../../editor/bindings';
import { DataEditRow, type DataEditRowProps } from './dataHome/DataEditRow';
import type { BindingAccepts } from '../../../shared/properties/bindingAccepts';
import { acceptsReasonKey, nothingTakesKey, rowFitsOf, shownRoots, type RowFit } from './dataPickerAccepts';
import { Switch } from '../../ui/Switch';


function ancestorsOf(path: string | undefined): string[] {
  const pathText = path || '';
  assert(pathText.length <= LIMITS.attrCharsMax, 'DataPicker: binding path limit exceeded');
  const steps = pathSteps(pathText) ?? [];
  return steps.slice(0, -1).map((step) => pathText.slice(0, step.end));
}

function flatten(nodes: readonly PickerNode[]): PickerNode[] {
  const pending = nodes.map((node) => ({ node, depth: 0 })).reverse();
  const out: PickerNode[] = [];
  assert(pending.length <= LIMITS.treeNodesMax, 'DataPicker: node limit exceeded');
  for (let visited = 0; pending.length; visited++) {
    assert(visited < LIMITS.treeNodesMax, 'DataPicker: node limit exceeded');
    const next = pending.pop();
    assert(next !== undefined, 'DataPicker: queued node exists');
    assert(next.depth <= LIMITS.treeDepthMax, 'DataPicker: depth limit exceeded');
    out.push(next.node);
    const children = next.node.children ?? [];
    assert(out.length + pending.length + children.length <= LIMITS.treeNodesMax, 'DataPicker: node limit exceeded');
    for (let index = children.length - 1; index >= 0; index--) {
      const node = children[index];
      assert(node !== undefined, 'DataPicker: child exists');
      pending.push({ node, depth: next.depth + 1 });
    }
  }
  return out;
}

export function searchMatches(tree: readonly PickerNode[], needle: string): { readonly node: PickerNode; readonly root: PickerNode }[] {
  assert(needle === needle.toLowerCase(), 'searchMatches: the needle is lower case');
  return withRoots(tree).filter(({ node }) => node.path.toLowerCase().includes(needle) || String(node.preview).toLowerCase().includes(needle));
}

function withRoots(tree: readonly PickerNode[]): { readonly node: PickerNode; readonly root: PickerNode }[] {
  const out = tree.flatMap((root) => flatten([root]).map((node) => ({ node, root })));
  assert(out.length <= LIMITS.treeNodesMax * Math.max(tree.length, 1), 'DataPicker: node limit exceeded');
  return out;
}

export function needOf(root: Pick<PickerNode, 'query' | 'importNeed'>): PickNeed | undefined {
  if (root.query !== undefined) {
    return { kind: 'collection', collection: root.query.collection, name: root.query.name };
  }
  if (root.importNeed !== undefined) {
    return { kind: 'import', import: root.importNeed, name: root.importNeed.name };
  }
  return undefined;
}

function withCurrent(tree: readonly PickerNode[], current: string | undefined, translate: Translator) {
  const flat = flatten(tree);
  if (!current) {
    return tree;
  }
  if (flat.some((node) => node.path === current)) {
    return tree;
  }
  const anchors: PickerNode[] = [];
  for (const ancestor of ancestorsOf(current)) {
    const found = flat.find((node) => node.path === ancestor);
    if (found) {
      anchors.push(found);
    }
  }
  const anchor = anchors[anchors.length - 1];
  const missing: PickerNode = {
    path: current,
    key: anchor ? current.slice(anchor.path.length).replace(/^\./, '') : current,
    kind: missingLabel(anchors, translate),
    preview: '',
    children: undefined,
    missing: true,
  };
  if (!anchor) {
    return [...(tree || []), missing];
  }
  const anchorPath = anchor.path;
  const graft = (nodes: readonly PickerNode[], depth: number): readonly PickerNode[] => {
    assert(depth <= LIMITS.treeDepthMax, 'DataPicker: depth limit exceeded');
    return nodes.map((node) =>
      node.path === anchorPath
        ? { ...node, children: [...(node.children || []), missing] }
        : node.children
          ? { ...node, children: graft(node.children, depth + 1) }
          : node,
    );
  };
  return graft(tree || [], 0);
}

type Navigation = ItemPosition;
interface Entries extends Navigation {
  readonly label: string;
  readonly onStep: (step: -1 | 1) => void;
}
export interface PickerNode {
  readonly path: string;
  readonly key: string;
  readonly kind: string;
  readonly preview: string;
  readonly previewRef?: TypedMessageRef | undefined;
  readonly children: readonly PickerNode[] | undefined;
  readonly section?: string;
  readonly nav?: Navigation;
  readonly entryCount?: number;
  readonly query?: { readonly collection: string; readonly name: string };
  readonly importNeed?: ImportNeed;
  readonly unbindable?: string;
  readonly unbindableRef?: TypedMessageRef | undefined;
  readonly note?: string;
  readonly code?: string | undefined;
  readonly noteRef?: TypedMessageRef | undefined;
  readonly detail?: string;
  readonly detailRef?: TypedMessageRef | undefined;
  readonly lazy?: boolean;
  readonly pickable?: boolean;
  readonly missing?: boolean;
  readonly image?: string;
  readonly importSpec?: string;
  readonly imageAddress?: string | undefined;
  readonly part?: FrontmatterPart;
}
export interface DataPickerProps {
  readonly tree?: readonly PickerNode[] | undefined;
  readonly current?: string | undefined;
  readonly entries?: Entries | undefined;
  readonly onStepItem?: (path: string, step: -1 | 1, count: number, index: number) => void;
  readonly onPick: (path: string, need: PickNeed | undefined) => void;
  readonly onExpand?: (node: PickerNode, index: number | undefined) => void;
  readonly origin?: DataOrigin | undefined;
  readonly onWrite?: () => void;
  readonly edit?: DataEditRowProps | undefined;
  readonly footer?: boolean;
  readonly lead?: ReactNode;
  readonly propSettings?: PropSettingsOffer | undefined;
  readonly sources?: 'folded' | 'open';
  readonly rows?: 'data' | 'lead';
  readonly accepts?: BindingAccepts | undefined;
}

export default function DataPicker(props: DataPickerProps) {
  const allowCode = useCodeAccess();
  const { entries, onStepItem, onPick, onWrite, edit, footer = true, lead } = props;
  const translate = useTranslate();
  const state = useDataPicker(props);
  const { query, setQuery, searchRef, listRef } = state;
  const origin = props.origin;
  const { propSettings } = props;
  const editing = propSettings === undefined ? undefined : state.settingsKey;
  return (
    <>
      {}
      <div className={editing === undefined ? 'data-picker' : 'data-picker is-covered'}>
        {}
        {lead !== undefined && <div className="dp-lead">{lead}</div>}
        {}
        {entries && entries.count > 1 && <EntryNavigation entries={entries} />}
        {props.rows !== 'lead' && (
          <>
            <DataSearch
              value={query}
              label={translate('props.dataPicker.search')}
              inputRef={searchRef}
              activeId={query === '' && state.current !== undefined ? state.selectedId : undefined}
              onEnter={() => {
                if (query === '') {
                  state.pickCurrent();
                }
              }}
              onChange={setQuery}
              end={
                props.accepts === undefined ? undefined : (
                  <OnlyMatchingSwitch on={state.onlyMatching} onToggle={() => state.setOnlyMatching(state.onlyMatching ? 'off' : 'on')} />
                )
              }
            />
            <DataPickerResults state={state} origin={origin} folding={props.sources ?? 'folded'} onPick={onPick} onStepItem={onStepItem} listRef={listRef} />
          </>
        )}
        {}
        {allowCode && edit !== undefined && <DataEditRow {...edit} />}
        {allowCode && footer && (
          <div className="dp-foot" onMouseDown={(event) => event.preventDefault()} onClick={onWrite}>
            <CodeIcon size={11} />
            {translate('props.dataPicker.writeExpression')}
          </div>
        )}
      </div>
      {editing !== undefined && propSettings !== undefined && <div className="dp-property-settings">{propSettings.render(editing, state.closeSettings)}</div>}
    </>
  );
}

function DataPickerResults({
  state,
  origin,
  folding,
  onPick,
  onStepItem,
  listRef,
}: {
  readonly state: PickerState;
  readonly origin: DataOrigin | undefined;
  readonly folding: 'folded' | 'open';
  readonly onPick: DataPickerProps['onPick'];
  readonly onStepItem: DataPickerProps['onStepItem'];
  readonly listRef: React.RefObject<HTMLDivElement>;
}) {
  const translate = useTranslate();
  const { matches: allMatches, tree: allRoots } = state;
  const pictures = useImportPictures(allRoots);
  const tree = state.hideBlocked ? shownRoots(allRoots, state.fits) : allRoots;
  const matches = allMatches === undefined || !state.hideBlocked ? allMatches : allMatches.filter((match) => state.fitOf(match.node) !== 'blocked');
  const nothingFits = state.hideBlocked && state.acceptsKind !== undefined && allRoots.length > 0 && tree.length === 0;
  return (
    <ImportedImageContext.Provider value={pictures.site}>
      <ImportPicturePaths.Provider value={pictures.paths}>
        <div className="dp-list" ref={listRef}>
          {}
          {matches ? (
            matches.map((match, index) => {
              const context = partContext(match.root, origin, translate);
              const previous = matches[index - 1];
              const heading = context !== undefined && (previous === undefined || partContext(previous.root, origin, translate) !== context);
              return (
                <React.Fragment key={match.node.path}>
                  {heading && <DataSubsection heading={context} />}
                  <DataRow node={match.node} depth={0} showPath root={match.root} state={state} onPick={onPick} onStepItem={onStepItem} />
                </React.Fragment>
              );
            })
          ) : (
            <DataRoots nodes={tree} origin={origin} folding={folding} state={state} onPick={onPick} onStepItem={onStepItem} />
          )}
          {nothingFits && state.acceptsKind !== undefined ? (
            <div className="dp-empty dp-empty-fit">
              {translate(nothingTakesKey(state.acceptsKind))}
              <button type="button" className="dp-empty-action" onMouseDown={(event) => event.preventDefault()} onClick={() => state.setOnlyMatching('off')}>
                {translate('props.dataPicker.showAll')}
              </button>
            </div>
          ) : (
            ((matches && !matches.length) || (!matches && !tree.length)) && (
              <div className="dp-empty">{matches ? translate('props.dataPicker.noMatch') : translate('props.dataPicker.empty')}</div>
            )
          )}
        </div>
      </ImportPicturePaths.Provider>
    </ImportedImageContext.Provider>
  );
}

const ImportPicturePaths = createContext<ReadonlySet<string>>(new Set());

function useImportPictures(tree: readonly PickerNode[]): { readonly site: ImportedImageSite; readonly paths: ReadonlySet<string> } {
  const outer = useContext(ImportedImageContext);
  const paths = useMemo(() => {
    const found = new Set<string>();
    for (const node of tree) {
      if (node.importSpec !== undefined && rowMayDrawPicture(found.size)) {
        found.add(node.path);
      }
    }
    for (const node of flatten(tree)) {
      if (node.imageAddress !== undefined && rowMayDrawPicture(found.size)) {
        found.add(node.path);
      }
    }
    assert(found.size <= IMPORT_PICTURE_ROWS_MAX, 'useImportPictures: the picture rows are bounded');
    return found;
  }, [tree]);
  const entries = useAssetEntries(paths.size > 0 ? outer.projectPath : undefined);
  const site = useMemo(() => ({ ...outer, entries: entries.length === 0 ? undefined : entries }), [outer, entries]);
  return { site, paths };
}

function useDataPicker({ tree: rawTree, current: written, onExpand, onPick, propSettings, accepts }: DataPickerProps) {
  const translate = useTranslate();
  const current = useMemo(() => revealPathOf(written, rawTree ?? []), [written, rawTree]);
  const [sections, setSections] = useState<ReadonlySet<string>>(() => sectionsHolding(rawTree ?? [], current));
  const [query, setQuery] = useState('');
  const [settingsKey, setSettingsKey] = useState<string | undefined>(undefined);
  const tree = useMemo(() => orderFrontmatterParts(withCurrent(rawTree ?? [], current, translate)), [rawTree, current, translate]);
  const fits = useMemo(() => rowFitsOf(tree, accepts, current), [tree, accepts, current]);
  const [onlyMatching, setOnlyMatchingState] = useState(readOnlyMatching);
  const setOnlyMatching = (choice: OnlyMatching): void => {
    setOnlyMatchingState(choice === 'on');
    writeOnlyMatching(choice);
  };
  const fitOf = (node: PickerNode): RowFit => fits.get(node) ?? 'pick';
  const [pages, setPages] = useState<EntryPages>(() => pagesOfPath(current));
  const [open, setOpen] = useState(() => {
    const start = new Set(ancestorsOf(current));
    if (!start.size && current === undefined) {
      const first = (tree || []).find((node) => node.children?.length && node.section !== 'collections' && needOf(node) === undefined);
      if (first) {
        start.add(first.path);
        const page = entryPageOf(first, pages);
        if (page !== undefined) {
          start.add(entryPath(first.path, page.index));
        }
      }
    }
    return start;
  });
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const selectedRef = useRef<HTMLDivElement>(null);
  const selectedId = useId();
  const revealedRef = useRef<string | undefined>(undefined);

  useLayoutEffect(() => {
    const list = listRef.current;
    const row = selectedRef.current;
    if (list === null || row === null || current === undefined || revealedRef.current === current) {
      return;
    }
    revealedRef.current = current;
    list.scrollTop = revealScrollTop(list, row);
  });

  const pickCurrent = (): boolean => {
    if (current === undefined) {
      return false;
    }
    const found = withRoots(tree).find(({ node }) => node.path === current);
    if (found === undefined || found.node.unbindable !== undefined || found.node.pickable === false) {
      return false;
    }
    if (fitOf(found.node) !== 'pick') {
      return false;
    }
    onPick(found.node.path, needOf(found.root));
    return true;
  };

  const needle = query.trim().toLowerCase();
  const matches = useMemo(() => {
    if (!needle) {
      return undefined;
    }
    return searchMatches(tree, needle);
  }, [needle, tree]);

  useEffect(() => {
    if (onExpand === undefined) {
      return;
    }
    for (const node of flatten(tree)) {
      const page = open.has(node.path) && node.query !== undefined ? entryPageOf(node, pages) : undefined;
      if (page !== undefined && shownEntryRows(node.path, node.children ?? [], page).unread) {
        onExpand(node, page.index);
      }
    }
  }, [tree, open, pages, onExpand]);

  const toggle = (node: PickerNode) => {
    if (node.lazy && !node.children?.length) {
      onExpand?.(node, undefined);
    }
    const page = entryPageOf(node, pages);
    setOpen((previous) => {
      const next = new Set(previous);
      if (next.has(node.path)) {
        next.delete(node.path);
      } else {
        next.add(node.path);
        if (page !== undefined) {
          next.add(entryPath(node.path, page.index));
        }
      }
      return next;
    });
  };

  const stepEntry = (node: PickerNode, step: -1 | 1) => {
    const page = entryPageOf(node, pages);
    assert(page !== undefined, 'DataPicker: only a list of entries is stepped');
    const index = steppedEntryIndex(page, step);
    setPages((previous) => ({ ...previous, [node.path]: index }));
    setOpen((previous) => new Set(previous).add(entryPath(node.path, index)));
  };

  const closeSettings = (): void => {
    setSettingsKey(undefined);
    searchRef.current?.focus();
  };

  const toggleSection = (section: string): void => {
    setSections((previous) => {
      const next = new Set(previous);
      if (next.has(section)) {
        next.delete(section);
      } else {
        next.add(section);
      }
      return next;
    });
  };

  return {
    query,
    setQuery,
    sections,
    toggleSection,
    tree,
    open,
    pages,
    searchRef,
    listRef,
    selectedRef,
    selectedId,
    pickCurrent,
    matches,
    toggle,
    stepEntry,
    current,
    settingsKey,
    openSettings: setSettingsKey,
    closeSettings,
    keyOf: propSettings?.keyOf,
    fitOf,
    fits,
    acceptsKind: accepts,
    onlyMatching,
    setOnlyMatching,
    hideBlocked: accepts !== undefined && onlyMatching,
    acceptsReason: accepts === undefined ? undefined : acceptsReasonKey(accepts),
  };
}

type PickerState = ReturnType<typeof useDataPicker>;
interface RowProps {
  readonly node: PickerNode;
  readonly depth: number;
  readonly inset?: number;
  readonly showPath: boolean;
  readonly root: PickerNode | undefined;
  readonly state: PickerState;
  readonly onPick: DataPickerProps['onPick'];
  readonly onStepItem: DataPickerProps['onStepItem'];
}
function DataRow({ node, depth, inset = 0, showPath, root, state, onPick, onStepItem }: RowProps) {
  const translate = useTranslate();
  const translateRef = useTranslateRef();
  assert(depth <= LIMITS.treeDepthMax, 'DataPicker: render depth limit exceeded');
  const { open, pages, current, selectedRef, selectedId, toggle, stepEntry } = state;
  const expandable = !!node.children?.length || node.lazy;
  const isOpen = open.has(node.path);
  const page = isOpen ? entryPageOf(node, pages) : undefined;
  const shown = page === undefined ? undefined : shownEntryRows(node.path, node.children ?? [], page);
  const from = root || node;
  const isCurrent = node.path === current;
  const fit = state.fitOf(node);
  const passage = isPassage(node, fit);
  if (state.hideBlocked && fit === 'blocked') {
    return undefined;
  }
  return (
    <React.Fragment key={node.path}>
      <DataTreeRow
        depth={depth}
        inset={inset}
        label={showPath ? node.path : node.key}
        title={`${node.path} — ${rowReason(node, fit, state.acceptsReason, translate, translateRef)}`}
        detail={node.detailRef !== undefined ? translateRef(node.detailRef) : node.detail}
        expandable={expandable === true}
        open={isOpen}
        selected={isCurrent}
        tone={rowTone(node, fit)}
        check="selected-only"
        rowRef={isCurrent ? selectedRef : undefined}
        id={isCurrent && !showPath ? selectedId : undefined}
        lead={<DataRowLead node={node} depth={depth} />}
        value={
          node.nav && onStepItem ? (
            <ItemNavigation path={node.path} nav={node.nav} onStepItem={onStepItem} />
          ) : page !== undefined ? (
            <ItemNavigation
              path={node.path}
              nav={page}
              label={shown === undefined ? undefined : itemLabelOf(shown.rows, entryPath(node.path, page.index))}
              onStepItem={(_path, step) => stepEntry(node, step)}
            />
          ) : node.note !== undefined ? (
            <span className="dp-val kind">{node.noteRef !== undefined ? translateRef(node.noteRef) : node.note}</span>
          ) : chipValueOfNode(node).kind === 'markup' ? (
            <MarkupValue preview={node.preview} />
          ) : (
            <PreviewValue preview={previewText(node, translate)} kind={treeKindLabel(node.kind, translate)} image={node.image} />
          )
        }
        end={state.keyOf !== undefined && <PropSettingsSlot propKey={settingsKeyOf(node, state.keyOf)} onOpen={state.openSettings} />}
        onToggle={() => toggle(node)}
        onPick={() => (passage ? toggle(node) : onPick(node.path, needOf(from)))}
      />
      {isOpen &&
        (shown !== undefined ? (
          <>
            {}
            {pagedRows(shown.rows, page === undefined ? undefined : entryPath(node.path, page.index)).map((child) => (
              <DataRow
                key={child.path}
                node={child}
                depth={depth + 1}
                inset={inset}
                showPath={false}
                root={from}
                state={state}
                onPick={onPick}
                onStepItem={onStepItem}
              />
            ))}
            {shown.unread && (
              <div className="dp-loading" style={{ paddingInlineStart: dataRowIndentPx(depth + 1) + inset }}>
                {translate('props.dataPicker.reading')}
              </div>
            )}
          </>
        ) : node.children?.length ? (
          node.children.map((child) => (
            <DataRow
              key={child.path}
              node={child}
              depth={depth + 1}
              inset={inset}
              showPath={false}
              root={from}
              state={state}
              onPick={onPick}
              onStepItem={onStepItem}
            />
          ))
        ) : node.lazy ? (
          <div className="dp-loading" style={{ paddingInlineStart: dataRowIndentPx(depth + 1) + inset }}>
            {translate('props.dataPicker.reading')}
          </div>
        ) : undefined)}
    </React.Fragment>
  );
}
export function pagedRows<Row extends { readonly path: string; readonly children?: readonly Row[] | undefined }>(
  rows: readonly Row[],
  chosen: string | undefined,
): readonly Row[] {
  const out = rows.flatMap((row) => (row.path === chosen && row.children !== undefined && row.children.length > 0 ? row.children : [row]));
  assert(out.length >= rows.length - 1, 'pagedRows: only the chosen item gives way to its fields');
  return out;
}

function itemLabelOf(rows: readonly PickerNode[], chosen: string): string | undefined {
  const item = rows.find((row) => row.path === chosen);
  const preview = item?.preview ?? '';
  const quoted = /^"([\s\S]*)"$/.exec(preview);
  if (quoted === null) {
    return undefined;
  }
  return quoted[1] === '' ? undefined : quoted[1];
}

const ONLY_MATCHING_KEY = 'stacki.dataPicker.onlyMatching';

function readOnlyMatching(): boolean {
  try {
    return globalThis.sessionStorage?.getItem(ONLY_MATCHING_KEY) !== 'off';
  } catch {
    return true;
  }
}

type OnlyMatching = 'on' | 'off';

function writeOnlyMatching(choice: OnlyMatching): void {
  try {
    globalThis.sessionStorage?.setItem(ONLY_MATCHING_KEY, choice);
  } catch {
  }
}

function OnlyMatchingSwitch({ on, onToggle }: { readonly on: boolean; readonly onToggle: () => void }) {
  const translate = useTranslate();
  const label = translate('props.dataPicker.onlyMatching');
  return (
    <span className="dp-only-matching" data-tooltip={translate('props.dataPicker.onlyMatchingHint')} onMouseDown={(event) => event.preventDefault()}>
      <span className="dp-only-matching-label" aria-hidden="true" onClick={onToggle}>
        {label}
      </span>
      <Switch label={label} checked={on} onToggle={onToggle} />
    </span>
  );
}

function rowTone(node: PickerNode, fit: RowFit): DataRowTone {
  if (node.missing === true) {
    return 'missing';
  }
  if (node.unbindable !== undefined) {
    return 'disabled';
  }
  if (fit === 'blocked') {
    return 'disabled';
  }
  return node.pickable === false ? 'path-only' : 'plain';
}

function isPassage(node: PickerNode, fit: RowFit): boolean {
  if (node.pickable === false) {
    return true;
  }
  return fit === 'reach';
}

function rowReason(
  node: PickerNode,
  fit: RowFit,
  acceptsReason: MessageKey | undefined,
  translate: Translator,
  translateRef: (ref: TypedMessageRef) => string,
): string {
  if (node.unbindableRef !== undefined) {
    return translateRef(node.unbindableRef);
  }
  if (node.unbindable !== undefined) {
    return node.unbindable;
  }
  if (fit !== 'pick' && acceptsReason !== undefined) {
    return translate(acceptsReason);
  }
  return rowValueWords(node, translate, translateRef);
}

function rowValueWords(node: PickerNode, translate: Translator, translateRef: (ref: TypedMessageRef) => string): string {
  if (node.code !== undefined) {
    return node.code;
  }
  if (node.note !== undefined) {
    return node.noteRef === undefined ? node.note : translateRef(node.noteRef);
  }
  const preview = previewText(node, translate);
  assert(preview.length <= LIMITS.attrCharsMax, 'rowValueWords: a preview is bounded');
  if (preview === '') {
    return treeKindLabel(node.kind, translate);
  }
  const quoted = /^"([\s\S]*)"$/.exec(preview);
  return quoted === null ? preview : (quoted[1] ?? '');
}

function MarkupValue({ preview }: { readonly preview: string }) {
  const text = preview.replace(/^"/, '').replace(/"$/, '');
  assert(text.length <= LIMITS.attrCharsMax, 'MarkupValue: a preview is bounded');
  return (
    <span className="dp-val dp-markup">
      <CodeInline text={text} language="html" />
    </span>
  );
}

function DataRowLead({ node, depth }: { readonly node: PickerNode; readonly depth: number }) {
  const translate = useTranslate();
  assert(depth >= 0, 'DataRowLead: depth is not negative');
  if (depth === 0 && node.section === 'props' && PROP_KIND_ICONS.has(node.kind) && chipValueOfNode(node).kind !== 'markup') {
    return <PropKindIcon node={node} />;
  }
  if (depth === 0 && node.section === 'collections') {
    return (
      <span
        className="dp-kind-icon"
        data-tooltip={translate('props.dataPicker.contentCollection')}
        aria-label={translate('props.dataPicker.contentCollection')}
      >
        <CmsIcon size={12} />
      </span>
    );
  }
  return <ValueKindIcon node={node} />;
}

function ImportRowIcon({ node, icon }: { readonly node: PickerNode; readonly icon: ReactNode }) {
  const allowed = useContext(ImportPicturePaths);
  const site = useContext(ImportedImageContext);
  const spec =
    node.importSpec ??
    (node.imageAddress === undefined ? undefined : imageAddressSpec(node.imageAddress, { projectPath: site.projectPath, fromFile: site.filePath }));
  return <ImportedThumb spec={spec} wanted={allowed.has(node.path)} icon={icon} />;
}

const drawsPicture = (node: PickerNode): boolean => node.importSpec !== undefined || node.imageAddress !== undefined;

function PropSettingsSlot({ propKey, onOpen }: { readonly propKey: string | undefined; readonly onOpen: (key: string) => void }) {
  const translate = useTranslate();
  return (
    <span className="dp-settings-slot">
      {propKey !== undefined && (
        <button
          type="button"
          className="dp-settings"
          aria-label={translate('props.dataPicker.editPropSettings', { name: propKey })}
          data-tooltip={translate('props.dataPicker.editSettings')}
          onMouseDown={(event) => event.preventDefault()}
          onClick={(event) => {
            event.stopPropagation();
            onOpen(propKey);
          }}
        >
          <GearIcon size={12} />
        </button>
      )}
    </span>
  );
}
function DataRoots({
  nodes,
  origin,
  folding,
  state,
  onPick,
  onStepItem,
}: {
  readonly nodes: readonly PickerNode[];
  readonly origin: DataOrigin | undefined;
  readonly folding: 'folded' | 'open';
  readonly state: PickerState;
  readonly onPick: DataPickerProps['onPick'];
  readonly onStepItem: DataPickerProps['onStepItem'];
}) {
  const translate = useTranslate();
  let section: string | undefined;
  let group: string | undefined;
  let part: string | undefined;
  return (nodes || []).map((node) => {
    const slot = slotOf(node);
    const previousSection = section;
    const sectionChanged = node.section !== undefined && node.section !== section;
    section = node.section || section;
    const groupChanged = slot.group !== undefined && slot.group !== group;
    const heads = groupChanged ? groupHeads(node, previousSection, origin, translate) : [];
    if (sectionChanged || groupChanged) {
      part = undefined;
    }
    group = slot.group ?? group;
    const keys = foldKeysOf(node, folding);
    const groupShown = keys.group === undefined || state.sections.has(keys.group);
    const partChanged = slot.part !== undefined && slot.part !== part;
    part = slot.part;
    const partShown = keys.part === undefined || state.sections.has(keys.part);
    const shown = groupShown && partShown;
    return (
      <React.Fragment key={`s:${node.path}`}>
        {heads.map((head) =>
          head.kind === 'part' ? (
            <DataSubsection key={`h:${head.heading}`} heading={head.heading} />
          ) : (
            <DataSection
              key={`h:${head.heading}`}
              heading={head.heading}
              tone={isComponentSection(head.section, origin) ? 'component' : 'source'}
              icon={<SectionIcon section={head.section} />}
              collapse={keys.group === undefined ? undefined : { open: groupShown, onToggle: () => state.toggleSection(keys.group ?? '') }}
              count={slot.group === PROJECT_FILES_GROUP ? rootCountOf(state.tree, PROJECT_FILES_GROUP) : undefined}
              title={slot.group === PROJECT_FILES_GROUP ? translate('props.dataPicker.section.projectFilesHint') : undefined}
            />
          ),
        )}
        {groupShown && partChanged && slot.part !== undefined && (
          <DataSection
            key={`p:${slot.part}`}
            nested
            heading={partHeading(node, translate) ?? slot.part}
            tone="source"
            icon={slot.partKind === 'file' ? <FileIcon size={11} className="dp-section-icon" /> : undefined}
            collapse={keys.part === undefined ? undefined : { open: partShown, onToggle: () => state.toggleSection(keys.part ?? '') }}
            count={rootCountOf(state.tree, slot.part)}
          />
        )}
        {shown && (
          <DataRow
            node={node}
            depth={0}
            inset={slot.part === undefined ? 0 : NESTED_INSET_PX}
            showPath={false}
            root={undefined}
            state={state}
            onPick={onPick}
            onStepItem={onStepItem}
          />
        )}
      </React.Fragment>
    );
  });
}

const NESTED_INSET_PX = 10;

function groupHeads(node: PickerNode, section: string | undefined, origin: DataOrigin | undefined, translate: Translator): ReturnType<typeof sectionHeads> {
  if (slotOf(node).group === PROJECT_FILES_GROUP) {
    return [{ kind: 'group', heading: translate('props.dataPicker.section.projectFiles'), section: PROJECT_FILES_GROUP }];
  }
  return node.section === undefined ? [] : sectionHeads(node.section, section, origin, translate);
}

export { isSourceSection } from './dataPickerModel';

function sectionsHolding(tree: readonly PickerNode[], current: string | undefined): ReadonlySet<string> {
  const steps = current === undefined ? [] : [...ancestorsOf(current), current];
  const sections = new Set<string>(startOpenKeys(tree));
  for (const node of tree) {
    if (steps.includes(node.path)) {
      const keys = foldKeysOf(node, 'folded');
      for (const key of [keys.group, keys.part]) {
        if (key !== undefined) {
          sections.add(key);
        }
      }
    }
  }
  assert(sections.size <= tree.length * 2 + 1, 'sectionsHolding: a group and a part per root at most');
  return sections;
}

function SectionIcon({ section }: { readonly section: string | undefined }) {
  if (section === 'props' || section === 'loop-component') {
    return <ElementComponentIcon size={11} className="dp-section-icon" />;
  }
  if (section === 'collections') {
    return <ContentCollectionIcon size={11} className="dp-section-icon" />;
  }
  if (section === 'frontmatter') {
    return <FrontmatterVariableIcon size={11} className="dp-section-icon" />;
  }
  if (section === PROJECT_DATA_SECTION || section === PROJECT_FILES_GROUP) {
    return <FileIcon size={11} className="dp-section-icon" />;
  }
  if (dataFileOfSection(section) !== undefined) {
    return <FileIcon size={11} className="dp-section-icon" />;
  }
  return undefined;
}

function EntryNavigation({ entries }: { readonly entries: Entries }) {
  const translate = useTranslate();
  return (
    <div className="dp-entry">
      <button
        type="button"
        className="dp-step"
        data-tooltip={translate('props.dataPicker.previousEntry')}
        aria-label={translate('props.dataPicker.previousEntry')}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => entries.onStep(-1)}
      >
        <ChevronLeftIcon size={12} />
      </button>
      <span className="dp-entry-label" data-tooltip={entries.label}>
        {entries.label}
      </span>
      <span className="dp-entry-count">
        {entries.index + 1}/{entries.count}
      </span>
      <button
        type="button"
        className="dp-step"
        data-tooltip={translate('props.dataPicker.nextEntry')}
        aria-label={translate('props.dataPicker.nextEntry')}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => entries.onStep(1)}
      >
        <ChevronRightIcon size={12} />
      </button>
    </div>
  );
}

const PROP_KIND_ICONS: ReadonlyMap<string, { readonly kind: ChipKind; readonly title: MessageKey }> = new Map([
  ['string', { kind: 'text', title: 'props.dataPicker.kind.text' }],
  ['text', { kind: 'text', title: 'props.dataPicker.kind.text' }],
  ['enum', { kind: 'text', title: 'props.dataPicker.kind.text' }],
  ['number', { kind: 'number', title: 'props.dataPicker.kind.number' }],
  ['boolean', { kind: 'boolean', title: 'props.dataPicker.kind.switch' }],
  ['rest props', { kind: 'object', title: 'props.dataPicker.kind.attributes' }],
  ['image', { kind: 'image', title: 'props.dataPicker.kind.image' }],
  ['image url', { kind: 'image', title: 'props.dataPicker.kind.image' }],
  ['list', { kind: 'list', title: 'props.dataPicker.kind.list' }],
] as const);

function PropKindIcon({ node }: { readonly node: PickerNode }) {
  const translate = useTranslate();
  const shown = PROP_KIND_ICONS.get(node.kind);
  if (shown === undefined) {
    return undefined;
  }
  const Icon = CHIP_KIND_ICONS[shown.kind];
  const icon = <Icon size={11} />;
  return (
    <span className="dp-kind-icon" data-tooltip={translate(shown.title)} aria-label={translate(shown.title)} data-chip-kind={shown.kind}>
      {drawsPicture(node) ? <ImportRowIcon node={node} icon={icon} /> : icon}
    </span>
  );
}

function ValueKindIcon({ node }: { readonly node: PickerNode }) {
  const translate = useTranslate();
  const found = chipValueOfNode(node);
  const value = isDecisive(found.kind) ? found : { kind: 'unknown' as const };
  const Icon = CHIP_KIND_ICONS[value.kind];
  const icon = <Icon size={11} />;
  return (
    <span className="dp-kind-icon" data-tooltip={chipKindWords(value, translate)} data-chip-kind={value.kind}>
      {drawsPicture(node) ? <ImportRowIcon node={node} icon={icon} /> : icon}
    </span>
  );
}

export function revealScrollTop(list: HTMLElement, row: HTMLElement): number {
  const listBox = list.getBoundingClientRect();
  const rowBox = row.getBoundingClientRect();
  if (rowBox.top >= listBox.top && rowBox.bottom <= listBox.bottom) {
    return list.scrollTop;
  }
  const centred = list.scrollTop + rowBox.top - listBox.top - Math.round((listBox.height - rowBox.height) / 2);
  const top = Math.min(Math.max(centred, 0), Math.max(list.scrollHeight - list.clientHeight, 0));
  assert(top >= 0, 'revealScrollTop: never above the list');
  return top;
}
