import { useEffect, useState } from 'react';
import { writeMetadata, readMetadata } from '../../ipc/projectMetadataBridge';
import {
  DESTINATION_LIMITS,
  NO_DESTINATIONS,
  nextDestinationLabel,
  parseDestinationsSource,
  parsePublishDestinations,
  type Destination,
  type DestinationId,
  type DestinationTarget,
  type OwnHosting,
  type PublishDestinations,
} from '../../../shared/properties/publishDestinations';
import { suggestDestination, type DetectedProject } from '../../../shared/properties/publishDestinationDefaults';
import { borrowsAnotherProvider } from '../../../shared/properties/publishDestinationConflicts';
import type { PublishConfig } from '../../../shared/properties/publishConfig';
import { DESTINATION_SUPPORT } from '../../ipc/publishCustomBridge';
import type { CustomHostInfo } from './useCustomHostInfo';

export type StoredDestinations =
  { readonly kind: 'read'; readonly base: string | undefined; readonly destinations: PublishDestinations } | { readonly kind: 'unreadable' };

export async function readStoredDestinations(projectPath: string): Promise<StoredDestinations> {
  try {
    const file = await readMetadata(projectPath, 'publishDestinations');
    return { kind: 'read', base: file.source, destinations: parseDestinationsSource(file.source) };
  } catch {
    return { kind: 'unreadable' };
  }
}

export type DestinationAccess = 'supported' | 'desktop-only' | 'unreadable';

export type DestinationHost = 'same' | 'cloudflare' | 'vercel' | 'netlify' | 'custom';

export function destinationHost(target: DestinationTarget): DestinationHost {
  switch (target.kind) {
    case 'cloudflare-environment':
    case 'cloudflare-worker':
    case 'cloudflare-pages':
    case 'vercel':
    case 'netlify':
      return 'same';
    case 'host':
      return target.hosting.provider === 'cloudflare-workers' ? 'cloudflare' : target.hosting.provider;
    case 'github-branch':
    case 'script':
    case 'link':
      return 'custom';
  }
}

function emptyOwnHosting(host: 'cloudflare' | 'vercel' | 'netlify'): OwnHosting {
  switch (host) {
    case 'cloudflare':
      return { provider: 'cloudflare-workers', accountId: '', project: '' };
    case 'vercel':
      return { provider: 'vercel', organizationId: '', projectId: '' };
    case 'netlify':
      return { provider: 'netlify', siteId: '' };
  }
}

interface Entry {
  readonly destination: Destination;
  readonly origin: 'suggested' | 'chosen';
}

const NOTHING_DETECTED: DetectedProject = { scripts: [], environments: [] };

export function useDestinationSettings(stored: StoredDestinations) {
  const original = stored.kind === 'read' ? stored.destinations : NO_DESTINATIONS;
  const [entries, setEntries] = useState<readonly Entry[]>(() => original.destinations.map((destination) => ({ destination, origin: 'chosen' })));
  const [base, setBase] = useState(stored.kind === 'read' ? stored.base : undefined);
  const access: DestinationAccess = !DESTINATION_SUPPORT ? 'desktop-only' : stored.kind === 'unreadable' ? 'unreadable' : 'supported';
  const destinations = entries.map((entry) => entry.destination);

  async function save(projectPath: string): Promise<void> {
    if (access !== 'supported') {
      return;
    }
    if (base === undefined && destinations.length === 0) {
      return;
    }
    const source = `${JSON.stringify(parsePublishDestinations({ version: 1, destinations: destinations.map(normalized) }), undefined, 2)}\n`;
    if (source === base) {
      return;
    }
    const written = await writeMetadata(projectPath, { kind: 'publishDestinations', source, ...(base === undefined ? {} : { base }) });
    setBase(written.source);
  }

  return {
    access,
    entries,
    setEntries,
    destinations,
    stored: original.destinations,
    full: destinations.length >= DESTINATION_LIMITS.destinationsMax,
    change: (destination: Destination) =>
      setEntries((previous) => previous.map((entry) => (entry.destination.id === destination.id ? { destination, origin: 'chosen' } : entry))),
    remove: (id: DestinationId) => setEntries((previous) => previous.filter((entry) => entry.destination.id !== id)),
    save,
  };
}

export type DestinationSettings = ReturnType<typeof useDestinationSettings>;

export function normalized(destination: Destination): Destination {
  const label = destination.label.trim();
  const trimmed = { ...destination, label };
  return destination.siteUrl === undefined ? trimmed : { ...trimmed, siteUrl: destination.siteUrl.trim().replace(/\/$/, '') };
}

function newDestinationId(): DestinationId {
  return `d-${crypto.randomUUID().slice(0, 8)}`;
}

export function useDestinationDefaults(production: PublishConfig, settings: DestinationSettings, info: CustomHostInfo | undefined, defaultLabel: string) {
  const { entries, setEntries, destinations, change, full } = settings;
  const stale = destinations.some((destination) => borrowsAnotherProvider(production, destination.target));
  const suggested = entries.some((entry) => entry.origin === 'suggested');
  const provider = production.hosting.provider;
  useEffect(() => {
    setEntries((previous) => refreshed(production, previous, info ?? NOTHING_DETECTED));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- revisited when what it is suggested from changes, not on every keystroke
  }, [provider, info, suggested, stale]);
  return {
    add: (): DestinationId | undefined => {
      if (full) {
        return undefined;
      }
      const labels = destinations.map((destination) => destination.label);
      const identity = { id: newDestinationId(), label: nextDestinationLabel(defaultLabel, labels) };
      const destination = suggestDestination(production, info ?? NOTHING_DETECTED, identity, destinations);
      setEntries((previous) => [...previous, { destination, origin: 'suggested' }]);
      return identity.id;
    },
    changeHost: (destination: Destination, host: DestinationHost) => {
      const { siteUrl: previous, ...rest } = destination;
      void previous;
      if (host === 'same' || host === 'custom') {
        const identity = { id: destination.id, label: destination.label };
        const others = destinations.filter((other) => other.id !== destination.id);
        const next = suggestDestination(production, info ?? NOTHING_DETECTED, identity, others, host);
        change({ ...rest, target: next.target, ...(next.siteUrl === undefined ? {} : { siteUrl: next.siteUrl }) });
      } else {
        change({ ...rest, target: { kind: 'host', hosting: emptyOwnHosting(host) } });
      }
    },
  };
}

function refreshed(production: PublishConfig, entries: readonly Entry[], detected: DetectedProject): readonly Entry[] {
  const next = entries.reduce<readonly Entry[]>((done, entry, index) => {
    const { destination, origin } = entry;
    if (origin === 'chosen' && !borrowsAnotherProvider(production, destination.target)) {
      return [...done, entry];
    }
    const others = [...done, ...entries.slice(index + 1)].map((other) => other.destination);
    const identity = { id: destination.id, label: destination.label };
    const suggestion = suggestDestination(production, detected, identity, others);
    const value = origin === 'suggested' ? suggestion : { ...destination, target: suggestion.target };
    return [...done, JSON.stringify(value) === JSON.stringify(destination) ? entry : { destination: value, origin }];
  }, []);
  return next.every((entry, index) => entry === entries[index]) ? entries : next;
}
