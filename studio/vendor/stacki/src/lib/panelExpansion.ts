import { useSyncExternalStore } from 'react';
import { assert } from '../../shared/core/assert';
import { forgetProjectPreference, loadProjectPreference, saveProjectPreference, type PreferenceStorage, type ProjectPreferenceSpec } from './projectPreference';

export const EXPANDABLE_PANELS = ['assets'] as const;
export type ExpandablePanel = (typeof EXPANDABLE_PANELS)[number];

export interface PanelExpansion {
  readonly expanded: boolean;
  readonly onToggle: () => void;
}

export const PANEL_EXPANSION_PROJECTS_MAX = 50;

const EXPANSION_MEMORY_MAX = EXPANDABLE_PANELS.length * PANEL_EXPANSION_PROJECTS_MAX;

function specFor(panel: ExpandablePanel): ProjectPreferenceSpec<boolean> {
  return {
    storageKey: `stacki.panelExpansion.${panel}`,
    projectsMax: PANEL_EXPANSION_PROJECTS_MAX,
    parseValue: (stored) => (stored === true ? true : undefined),
  };
}

const memory = new Map<string, boolean>();
const listeners = new Set<() => void>();

function memoryKey(panel: ExpandablePanel, project: string): string {
  return `${panel}\n${project}`;
}

export function readPanelExpanded(panel: ExpandablePanel, project: string, storage?: PreferenceStorage): boolean {
  assert(project.length > 0, 'An expanded panel belongs to a project');
  const key = memoryKey(panel, project);
  const known = memory.get(key);
  if (known !== undefined) {
    return known;
  }
  const stored = loadProjectPreference(specFor(panel), project, storage) === true;
  remember(key, { expanded: stored });
  return stored;
}

export function setPanelExpanded(panel: ExpandablePanel, project: string, place: { readonly expanded: boolean }, storage?: PreferenceStorage): void {
  const { expanded } = place;
  assert(project.length > 0, 'An expanded panel belongs to a project');
  const key = memoryKey(panel, project);
  if (memory.get(key) === expanded) {
    return;
  }
  remember(key, { expanded });
  if (expanded) {
    saveProjectPreference(specFor(panel), project, true, storage);
  } else {
    forgetProjectPreference(specFor(panel), project, storage);
  }
  for (const listener of [...listeners]) {
    listener();
  }
  assert(memory.get(key) === expanded, 'The panel is where it was moved');
}

export function usePanelExpanded(panel: ExpandablePanel, project: string): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => readPanelExpanded(panel, project),
  );
}

export function resetPanelExpansionMemory(): void {
  memory.clear();
}

function remember(key: string, value: { readonly expanded: boolean }): void {
  const { expanded } = value;
  memory.delete(key);
  memory.set(key, expanded);
  if (memory.size > EXPANSION_MEMORY_MAX) {
    const oldest = memory.keys().next().value;
    assert(oldest !== undefined, 'A full memory has an oldest entry');
    memory.delete(oldest);
  }
  assert(memory.size <= EXPANSION_MEMORY_MAX, 'The in-memory copy stays within its bound');
}

export function shouldEscapeExpanded(event: { readonly key: string; readonly defaultPrevented: boolean; readonly target: unknown }): boolean {
  if (event.key !== 'Escape' || event.defaultPrevented) {
    return false;
  }
  if (!(event.target instanceof HTMLElement)) {
    return true;
  }
  return !event.target.matches('input, textarea, [contenteditable], [contenteditable] *');
}
