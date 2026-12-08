import { Fragment, useCallback, useMemo, useState, type ReactNode } from 'react';
import type { VariableFile } from '../../ipc/variablesBridge';
import { useTranslate } from '../../lib/i18n/useTranslate';
import { FileEntryIcon } from '../../ui/ElementIcons';
import { ChevronDownIcon, ChevronRightIcon, CompactListViewIcon, FolderIcon } from '../../ui/Icons';
import SegmentedControl from '../../ui/SegmentedControl';
import {
  buildVariableTree,
  variableFileFolders,
  variableTreeApplies,
  variableTreeOpenAtStart,
  variableTreeRows,
  type VariableFolder,
  type VariableTreeRow,
} from './variableTree';
import { useVariableView, type VariableView } from './variableViewPreference';
import './variableTree.css';

export interface VariableTreeView {
  readonly applies: boolean;
  readonly view: VariableView;
  readonly choose: (view: VariableView) => void;
  readonly rows: readonly VariableTreeRow[] | undefined;
  readonly toggle: (path: string, open: boolean) => void;
}

const NO_FOLDERS: ReadonlySet<string> = new Set();

export function useVariableTreeView(projectPath: string, files: readonly VariableFile[], selectedFile: string | undefined): VariableTreeView {
  const [stored, choose] = useVariableView(projectPath);
  const applies = useMemo(() => variableTreeApplies(files), [files]);
  const view: VariableView = applies ? stored : 'list';
  const tree = useMemo(() => (view === 'tree' ? buildVariableTree(files) : undefined), [view, files]);
  const openAtStart = useMemo(() => (tree === undefined ? NO_FOLDERS : variableTreeOpenAtStart(tree, files.length)), [tree, files.length]);
  const [chosen, setChosen] = useState<ReadonlyMap<string, boolean>>(() => withFoldersOpen(new Map(), selectedFile));
  const [revealed, setRevealed] = useState(selectedFile);
  if (revealed !== selectedFile) {
    setRevealed(selectedFile);
    setChosen((current) => withFoldersOpen(current, selectedFile));
  }
  const rows = useMemo(
    () => (tree === undefined ? undefined : variableTreeRows(tree, (path) => chosen.get(path) ?? openAtStart.has(path))),
    [tree, chosen, openAtStart],
  );
  const toggle = useCallback((path: string, open: boolean) => setChosen((current) => new Map(current).set(path, open)), []);
  return { applies, view, choose, rows, toggle };
}

export function VariableViewToggle({ view, onChange }: { readonly view: VariableView; readonly onChange: (view: VariableView) => void }) {
  const translate = useTranslate();
  const list = translate('variables.panel.viewList');
  const tree = translate('variables.panel.viewTree');
  return (
    <SegmentedControl<VariableView>
      className="variable-view-toggle"
      widthMode="hug"
      tooltipSide="below"
      ariaLabel={translate('variables.panel.view')}
      value={view}
      onChange={onChange}
      options={[
        { value: 'list', label: <CompactListViewIcon size={14} />, ariaLabel: list, tooltip: list },
        { value: 'tree', label: <FolderIcon size={14} />, ariaLabel: tree, tooltip: tree },
      ]}
    />
  );
}

export interface VariableTreeRowsProps {
  readonly rows: readonly VariableTreeRow[];
  readonly onToggle: (path: string, open: boolean) => void;
  readonly renderFile: (file: VariableFile, indentPx: number) => ReactNode;
}

export function VariableTreeRows({ rows, onToggle, renderFile }: VariableTreeRowsProps) {
  return rows.map((row) =>
    row.kind === 'folder' ? (
      <VariableFolderRow key={`folder:${row.folder.path}`} folder={row.folder} depth={row.depth} open={row.open} onToggle={onToggle} />
    ) : (
      <Fragment key={`file:${row.file.rel}`}>{renderFile(row.file, fileIndentPx(row.depth))}</Fragment>
    ),
  );
}

interface FolderRowProps {
  readonly folder: VariableFolder;
  readonly depth: number;
  readonly open: boolean;
  readonly onToggle: (path: string, open: boolean) => void;
}

function VariableFolderRow({ folder, depth, open, onToggle }: FolderRowProps) {
  const translate = useTranslate();
  return (
    <div
      className="cms-collection variable-tree-folder"
      data-tooltip={folder.path}
      data-open={open ? 'true' : 'false'}
      style={{ paddingInlineStart: folderIndentPx(depth) }}
      onClick={() => onToggle(folder.path, !open)}
    >
      <span className="variable-tree-chevron" aria-hidden="true">
        {open ? <ChevronDownIcon size={12} /> : <ChevronRightIcon size={12} />}
      </span>
      <FileEntryIcon name={folder.name} kind="directory" open={open} />
      <span className="cms-collection-name">{folder.name}</span>
      <span className="cms-collection-count">{translate('variables.count', { count: folder.count })}</span>
    </div>
  );
}

const ROW_PADDING_PX = 8;
const LEVEL_INDENT_PX = 12;
const CHEVRON_SLOT_PX = 20;

function folderIndentPx(depth: number): number {
  return ROW_PADDING_PX + depth * LEVEL_INDENT_PX;
}

function fileIndentPx(depth: number): number {
  return folderIndentPx(depth) + CHEVRON_SLOT_PX;
}

function withFoldersOpen(chosen: ReadonlyMap<string, boolean>, file: string | undefined): ReadonlyMap<string, boolean> {
  if (file === undefined) {
    return chosen;
  }
  const next = new Map(chosen);
  for (const folder of variableFileFolders(file)) {
    next.set(folder, true);
  }
  return next;
}
