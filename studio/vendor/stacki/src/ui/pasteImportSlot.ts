import { useEffect, useSyncExternalStore } from 'react';

let project: string | undefined;
const listeners = new Set<() => void>();

function set(next: string | undefined): void {
  if (next !== project) {
    project = next;
    listeners.forEach((listener) => listener());
  }
}

export function usePasteImportHost(projectPath: string | undefined): void {
  useEffect(() => {
    set(projectPath);
    return () => set(undefined);
  }, [projectPath]);
}

export function pasteImportProject(): string | undefined {
  return project;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function usePasteImportProject(): string | undefined {
  return useSyncExternalStore(subscribe, pasteImportProject);
}
