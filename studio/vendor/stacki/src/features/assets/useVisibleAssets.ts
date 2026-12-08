import { useEffect, useMemo, useRef } from 'react';
import { useFormat, useTranslate } from '../../lib/i18n/useTranslate';
import { assert } from '../../../shared/core/assert';
import type { AssetRequest } from '../../ui/assetPick';
import type { AssetPanelEntry } from './assetPanelBridge';
import { kindMatches, type AssetFile } from './assetPaths';
import { effectiveSort, sortAssets, sortFolders, type AssetSort } from './assetOrder';
import { buildAssetIndex, isSearching, searchAssets } from './assetSearch';
import { EMPTY_FLAT_ASSETS, FLAT_ASSET_COUNT_MAX, buildFlatAssets, filterFlatAssets, type FlatAssets } from './assetFlatListing';
import type { AssetScopeChoice } from './assetScopePreferences';

export interface VisibleAssetsInput {
  readonly projectPath: string;
  readonly entries: readonly AssetPanelEntry[];
  readonly cwd: string;
  readonly query: string;
  readonly pickKind: AssetRequest['mediaKind'] | undefined;
  readonly sort: AssetSort;
  readonly scope: AssetScopeChoice;
}

export interface VisibleAssets {
  readonly folders: readonly AssetPanelEntry[];
  readonly files: readonly AssetFile[];
  readonly acrossFolders: boolean;
  readonly flat: FlatAssets;
}

const NO_FOLDERS: readonly AssetPanelEntry[] = [];

export function useVisibleAssets(input: VisibleAssetsInput): VisibleAssets {
  const { entries, cwd, query, pickKind } = input;
  const flatScope = input.scope.scope === 'all';
  const searching = isSearching(query);
  const sort = effectiveSort(input.sort, input.scope.scope);
  const accepts = useMemo(() => (file: AssetFile) => pickKind === undefined || kindMatches(pickKind, file.name), [pickKind]);
  const flat = useMemo(
    () => (flatScope ? buildFlatAssets(entries, { accepts, countMax: FLAT_ASSET_COUNT_MAX }) : EMPTY_FLAT_ASSETS),
    [flatScope, entries, accepts],
  );
  const index = useMemo(() => (flatScope ? undefined : buildAssetIndex(entries, accepts)), [flatScope, entries, accepts]);
  const folders = useMemo(
    () => (flatScope || searching ? NO_FOLDERS : sortFolders(entries.filter((entry) => entry.isDir && entry.parent === cwd))),
    [flatScope, searching, entries, cwd],
  );
  const kind = input.scope.kind;
  const files = useMemo(() => {
    if (flatScope) {
      return sortAssets(filterFlatAssets(flat, { kind, query }), sort);
    }
    if (searching && index !== undefined) {
      return sortAssets(searchAssets(index, query), sort);
    }
    return sortAssets(
      entries.filter((entry): entry is AssetFile => !entry.isDir && entry.parent === cwd && accepts(entry)),
      sort,
    );
  }, [flatScope, flat, kind, query, sort, searching, index, entries, cwd, accepts]);
  assert(!flatScope || folders.length === 0, 'The All assets grid lists no folders');
  assert(!flatScope || files.length <= FLAT_ASSET_COUNT_MAX, 'The All assets grid stays within its bound');
  return { folders, files, acrossFolders: flatScope || searching, flat };
}

export function useTruncationNotice(projectPath: string, flat: FlatAssets, showToast: (message: string, kind: 'error' | 'success') => void): void {
  const translate = useTranslate();
  const format = useFormat();
  const told = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!flat.truncated) {
      return;
    }
    const key = `${projectPath}\n${flat.totalCount}`;
    if (told.current === key) {
      return;
    }
    told.current = key;
    showToast(translate('assets.flat.truncated', { shown: format.formatNumber(flat.files.length), total: format.formatNumber(flat.totalCount) }), 'success');
  }, [flat, projectPath, showToast, translate, format]);
}
