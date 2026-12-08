import { useCallback, useState } from 'react';
import { loadProjectPreference, saveProjectPreference, type PreferenceStorage, type ProjectPreferenceSpec } from '../../lib/projectPreference';

export const VARIABLE_VIEWS_KEY = 'stacki.variablesPanel.view';

export const VARIABLE_VIEW_PROJECTS_MAX = 50;

export const VARIABLE_VIEWS = ['list', 'tree'] as const;
export type VariableView = (typeof VARIABLE_VIEWS)[number];

export const VARIABLE_VIEW_DEFAULT: VariableView = 'list';

export function isVariableView(input: unknown): input is VariableView {
  return VARIABLE_VIEWS.some((view) => view === input);
}

const SPEC: ProjectPreferenceSpec<VariableView> = {
  storageKey: VARIABLE_VIEWS_KEY,
  projectsMax: VARIABLE_VIEW_PROJECTS_MAX,
  parseValue: (stored) => (isVariableView(stored) ? stored : undefined),
};

export function loadVariableView(project: string, storage?: PreferenceStorage): VariableView {
  return loadProjectPreference(SPEC, project, storage) ?? VARIABLE_VIEW_DEFAULT;
}

export function saveVariableView(project: string, view: VariableView, storage?: PreferenceStorage): void {
  saveProjectPreference(SPEC, project, view, storage);
}

export function useVariableView(project: string): readonly [VariableView, (next: VariableView) => void] {
  const [view, setView] = useState(() => loadVariableView(project));
  const choose = useCallback(
    (next: VariableView): void => {
      setView(next);
      saveVariableView(project, next);
    },
    [project],
  );
  return [view, choose];
}
