import { useCallback, useState } from 'react';
import { loadProjectPreference, saveProjectPreference, type PreferenceStorage, type ProjectPreferenceSpec } from '../../lib/projectPreference';
import { ASSET_KIND_FILTER_DEFAULT, isAssetKindFilter, type AssetKindFilter } from './assetKinds';

export const ASSET_SCOPES_KEY = 'stacki.assetsPanel.scope';

export const ASSET_SCOPE_PROJECTS_MAX = 50;

export const ASSET_SCOPES = ['folders', 'all'] as const;
export type AssetScope = (typeof ASSET_SCOPES)[number];

export interface AssetScopeChoice {
  readonly scope: AssetScope;
  readonly kind: AssetKindFilter;
}

export const ASSET_SCOPE_CHOICE_DEFAULT: AssetScopeChoice = { scope: 'folders', kind: ASSET_KIND_FILTER_DEFAULT };

export function isAssetScope(input: unknown): input is AssetScope {
  return ASSET_SCOPES.some((scope) => scope === input);
}

function parseScopeChoice(stored: unknown): AssetScopeChoice | undefined {
  if (typeof stored !== 'object' || stored === null) {
    return undefined;
  }
  const scope: unknown = Reflect.get(stored, 'scope');
  const kind: unknown = Reflect.get(stored, 'kind');
  if (!isAssetScope(scope)) {
    return undefined;
  }
  return { scope, kind: isAssetKindFilter(kind) ? kind : ASSET_KIND_FILTER_DEFAULT };
}

const SPEC: ProjectPreferenceSpec<AssetScopeChoice> = { storageKey: ASSET_SCOPES_KEY, projectsMax: ASSET_SCOPE_PROJECTS_MAX, parseValue: parseScopeChoice };

export function loadAssetScopeChoice(project: string, storage?: PreferenceStorage): AssetScopeChoice {
  return loadProjectPreference(SPEC, project, storage) ?? ASSET_SCOPE_CHOICE_DEFAULT;
}

export function saveAssetScopeChoice(project: string, choice: AssetScopeChoice, storage?: PreferenceStorage): void {
  saveProjectPreference(SPEC, project, choice, storage);
}

export function useAssetScopeChoice(project: string): readonly [AssetScopeChoice, (next: AssetScopeChoice) => void] {
  const [choice, setChoice] = useState(() => loadAssetScopeChoice(project));
  const choose = useCallback(
    (next: AssetScopeChoice): void => {
      setChoice(next);
      saveAssetScopeChoice(project, next);
    },
    [project],
  );
  return [choice, choose];
}
