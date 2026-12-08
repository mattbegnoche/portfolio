import { publishingCustomHost } from '../../ipc/publishCustomBridge';
import { parseDeployLink, PRODUCTION_LINK, type DeployLinkDestination } from '../../../shared/properties/publishDeployLink';
import { parsePublishDestinations, otherDestinations, type Destination, type DestinationId } from '../../../shared/properties/publishDestinations';
import { destinationConflict } from '../../../shared/properties/publishDestinationConflicts';
import type { PublishConfig } from '../../../shared/properties/publishConfig';
import { described, type Described } from '../../../shared/properties/i18n/messageRef';
import { EMPTY_LINK_DRAFT, type LinkDraft } from './useCustomHostInfo';
import { normalized, type DestinationSettings } from './useDestinationSettings';

export type LinkDrafts = Readonly<Record<DeployLinkDestination, LinkDraft>>;

export const NO_LINK_DRAFTS: LinkDrafts = {};

export function linkDraft(drafts: LinkDrafts, destination: DeployLinkDestination): LinkDraft {
  return drafts[destination] ?? EMPTY_LINK_DRAFT;
}

function typedLinks(config: PublishConfig, settings: DestinationSettings, drafts: LinkDrafts): readonly (readonly [DeployLinkDestination, string])[] {
  const using = [
    ...(config.customHosting?.deploy === 'link' ? [PRODUCTION_LINK] : []),
    ...(settings.access === 'supported' ? settings.destinations.filter(usesLink).map((destination) => destination.id) : []),
  ];
  return using.flatMap((destination) => {
    const text = linkDraft(drafts, destination).text.trim();
    return text === '' ? [] : [[destination, text] as const];
  });
}

function usesLink(destination: Destination): boolean {
  return destination.target.kind === 'link';
}

export interface Refusal {
  readonly problem: Described;
  readonly destination?: DestinationId;
}

export function settingsRefusal(config: PublishConfig, settings: DestinationSettings, drafts: LinkDrafts): Refusal | undefined {
  if (settings.access === 'supported') {
    const { destinations } = parsePublishDestinations({ version: 1, destinations: settings.destinations.map(normalized) });
    for (const destination of destinations) {
      const conflict = destinationConflict(config, destination, otherDestinations(destinations, destination.id));
      if (!conflict.ok) {
        return { problem: conflict.error, destination: destination.id };
      }
    }
  }
  const links = typedLinks(config, settings, drafts).map(([, link]) => parseDeployLink(link));
  const invalid = links.find((link) => !link.ok);
  if (invalid !== undefined && !invalid.ok) {
    return { problem: invalid.error };
  }
  const values = links.map((link) => (link.ok ? link.value : ''));
  return new Set(values).size === values.length ? undefined : { problem: described('publish.destination.error.sharedLink') };
}

function forgottenLinks(settings: DestinationSettings): readonly DestinationId[] {
  if (settings.access !== 'supported') {
    return [];
  }
  return settings.stored.flatMap((saved) => {
    const now = settings.destinations.find((destination) => destination.id === saved.id);
    if (now === undefined) {
      return [saved.id];
    }
    return usesLink(saved) && !usesLink(now) ? [saved.id] : [];
  });
}

export async function saveDeployLinks(
  projectPath: string,
  config: PublishConfig,
  settings: DestinationSettings,
  drafts: LinkDrafts,
): Promise<Described | undefined> {
  for (const destination of forgottenLinks(settings)) {
    const removed = await publishingCustomHost(projectPath, { action: 'removeLink', destination });
    if (removed.kind === 'failed') {
      return removed;
    }
  }
  for (const [destination, link] of typedLinks(config, settings, drafts)) {
    const result = await publishingCustomHost(projectPath, { action: 'saveLink', destination, link });
    if (result.kind === 'failed') {
      return result;
    }
  }
  return undefined;
}
