
import { assert } from '../../../../shared/core/assert';
import { samePinnedLocation, type PinnedLocation } from './pinnedLocation';

interface Held {
  readonly projectPath: string;
  readonly pin: PinnedLocation;
}

let held: Held | undefined;
const listeners = new Set<() => void>();

export function pinnedLocationFor(projectPath: string | undefined): PinnedLocation | undefined {
  if (projectPath === undefined || held === undefined) {
    return undefined;
  }
  return held.projectPath === projectPath ? held.pin : undefined;
}

export function pinLocation(projectPath: string, pin: PinnedLocation): void {
  assert(projectPath.length > 0, 'pinLocation: a pin belongs to a project');
  if (held !== undefined && held.projectPath === projectPath && samePinnedLocation(held.pin, pin)) {
    return;
  }
  held = { projectPath, pin };
  notify();
}

export function unpinLocation(): void {
  if (held === undefined) {
    return;
  }
  held = undefined;
  notify();
}

export function onPinnedLocation(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function pinnedLocationSnapshot(): Held | undefined {
  return held;
}

function notify(): void {
  for (const listener of listeners) {
    listener();
  }
}
