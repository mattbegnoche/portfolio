import { list, record, text } from '../core/boundary';
import { assert } from '../core/assert';
import { parsePublishedSiteURL } from './publishSite';
import { isPublishScriptName, parseHosting, type Hosting, type PublishTarget } from './publishConfig';

export const DESTINATION_LIMITS = {
  destinationsMax: 10,
  sourceCharsMax: 65_536,
  hooksMax: 8,
  idCharsMax: 40,
  labelCharsMax: 60,
  branchCharsMax: 100,
  workerNameCharsMax: 63,
  netlifyAliasCharsMax: 37,
  environmentsMax: 20,
} as const satisfies Record<string, number>;

export type DestinationId = string;

export const DESTINATION_ID_PATTERN = '^[a-z][a-z0-9-]{0,39}$';
export const RESERVED_DESTINATION_IDS: readonly string[] = ['production', 'all', 'github', 'hosting', 'default'];
export const LEGACY_DESTINATION_ID = 'staging';
const LEGACY_LABEL = 'Staging';

export function parseDestinationId(input: unknown): DestinationId {
  const value = text(input);
  if (value.length > DESTINATION_LIMITS.idCharsMax || !new RegExp(DESTINATION_ID_PATTERN).test(value)) {
    throw new Error('A destination id is a short lowercase name.');
  }
  if (RESERVED_DESTINATION_IDS.includes(value)) {
    throw new Error('That destination id is reserved.');
  }
  assert(value === value.toLowerCase(), 'An id names the same file on every filesystem');
  return value;
}

export type PublishRequestTarget = PublishTarget | `destination:${DestinationId}`;

const REQUEST_PREFIX = 'destination:';

export function destinationRequest(id: DestinationId): PublishRequestTarget {
  assert(parseDestinationId(id) === id, 'A publish request names a valid destination');
  return `destination:${id}`;
}

export function requestedDestination(target: PublishRequestTarget): DestinationId | undefined {
  if (target === 'all' || target === 'github' || target === 'hosting') {
    return undefined;
  }
  assert(target.startsWith(REQUEST_PREFIX), 'A destination request says that it is one');
  const id = target.slice(REQUEST_PREFIX.length);
  assert(!RESERVED_DESTINATION_IDS.includes(id), 'A destination request never names production');
  return id;
}

export function parsePublishRequestTarget(input: unknown): PublishRequestTarget {
  if (input === 'all' || input === 'github' || input === 'hosting') {
    return input;
  }
  if (typeof input === 'string' && input.startsWith(REQUEST_PREFIX) && input.length <= REQUEST_PREFIX.length + DESTINATION_LIMITS.idCharsMax) {
    return `destination:${parseDestinationId(input.slice(REQUEST_PREFIX.length))}`;
  }
  throw new Error('Choose all, github, hosting, or one saved destination as the publish target.');
}

export type OwnHosting = Exclude<Hosting, { readonly provider: 'none' }>;

export type DestinationTarget =
  | { readonly kind: 'cloudflare-environment'; readonly environment: string }
  | { readonly kind: 'cloudflare-worker'; readonly project: string }
  | { readonly kind: 'cloudflare-pages'; readonly branch: string }
  | { readonly kind: 'vercel' }
  | { readonly kind: 'netlify'; readonly alias: string }
  | { readonly kind: 'host'; readonly hosting: OwnHosting }
  | { readonly kind: 'github-branch'; readonly branch: string }
  | { readonly kind: 'script'; readonly script: string }
  | { readonly kind: 'link'; readonly branch: string };

export type DestinationKind = DestinationTarget['kind'];

export interface Destination {
  readonly id: DestinationId;
  readonly label: string;
  readonly target: DestinationTarget;
  readonly buildScript: string;
  readonly beforePublish: readonly string[];
  readonly afterPublish: readonly string[];
  readonly siteUrl?: string;
}

export interface PublishDestinations {
  readonly version: 1;
  readonly destinations: readonly Destination[];
}

export const NO_DESTINATIONS: PublishDestinations = { version: 1, destinations: [] };

export function findDestination(destinations: PublishDestinations, id: DestinationId): Destination | undefined {
  return destinations.destinations.find((destination) => destination.id === id);
}

export function otherDestinations(destinations: readonly Destination[], id: DestinationId): readonly Destination[] {
  const others = destinations.filter((destination) => destination.id !== id);
  assert(others.length <= destinations.length, 'Leaving one out never adds one');
  return others;
}

export function destinationLabelKey(label: string): string {
  return label
    .normalize('NFKC')
    .replace(/\p{Cf}/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

const RESERVED_LABELS: readonly string[] = ['production', 'github'];

export type LabelProblem = 'blank' | 'invalid' | 'reserved' | 'taken';

export function destinationLabelProblem(label: string, others: readonly string[]): LabelProblem | undefined {
  const key = destinationLabelKey(label);
  if (key === '') {
    return 'blank';
  }
  if (label.trim().length > DESTINATION_LIMITS.labelCharsMax || /[/\\\p{Cc}‪-‮⁦-⁩]/u.test(label)) {
    return 'invalid';
  }
  if (RESERVED_LABELS.includes(key)) {
    return 'reserved';
  }
  return others.some((other) => destinationLabelKey(other) === key) ? 'taken' : undefined;
}

export function nextDestinationLabel(base: string, labels: readonly string[]): string {
  assert(destinationLabelKey(base) !== '', 'A default label has words');
  assert(labels.length <= DESTINATION_LIMITS.destinationsMax, 'Labels stay bounded');
  const taken = new Set(labels.map(destinationLabelKey));
  const candidates = Array.from({ length: DESTINATION_LIMITS.destinationsMax + 1 }, (_, index) => (index === 0 ? base : `${base} ${index + 1}`));
  const free = candidates.find((candidate) => !taken.has(destinationLabelKey(candidate)));
  assert(free !== undefined, 'There are more candidates than labels');
  return free;
}

export function parseDestinationsSource(source: string | undefined): PublishDestinations {
  if (source === undefined) {
    return NO_DESTINATIONS;
  }
  if (source.length > DESTINATION_LIMITS.sourceCharsMax) {
    throw new Error('Publish destinations exceed 64 KiB.');
  }
  const input: unknown = JSON.parse(source);
  return parsePublishDestinations(input);
}

export function parsePublishDestinations(input: unknown): PublishDestinations {
  const value = record(input);
  if (value['version'] !== 1) {
    throw new Error('Unsupported publish destinations version.');
  }
  requireKeys(value, ['version', 'destinations']);
  const entries = list((entry) => entry)(value['destinations']);
  if (entries.length > DESTINATION_LIMITS.destinationsMax) {
    throw new Error(`A project has at most ${DESTINATION_LIMITS.destinationsMax} publish destinations.`);
  }
  const destinations = entries.map(parseDestination);
  if (new Set(destinations.map((destination) => destination.id)).size !== destinations.length) {
    throw new Error('Each publish destination has its own id.');
  }
  if (new Set(destinations.map((destination) => destinationLabelKey(destination.label))).size !== destinations.length) {
    throw new Error('Each publish destination has its own label.');
  }
  assert(destinations.length <= DESTINATION_LIMITS.destinationsMax, 'Saved destinations stay bounded');
  return { version: 1, destinations };
}

function parseDestination(input: unknown): Destination {
  const value = record(input);
  requireKeys(value, ['id', 'label', 'name', 'target', 'buildScript', 'beforePublish', 'afterPublish', 'siteUrl']);
  const id = parseDestinationId(value['id']);
  return {
    id,
    label: parseDestinationLabel(savedLabel(id, value)),
    target: parseDestinationTarget(value['target']),
    buildScript: scriptName(value['buildScript']),
    beforePublish: scriptNames(value['beforePublish']),
    afterPublish: scriptNames(value['afterPublish']),
    ...(value['siteUrl'] === undefined ? {} : { siteUrl: parseDestinationSiteURL(value['siteUrl']) }),
  };
}

function savedLabel(id: DestinationId, value: Readonly<Record<string, unknown>>): unknown {
  if (value['name'] === undefined) {
    return value['label'] ?? (id === LEGACY_DESTINATION_ID ? LEGACY_LABEL : undefined);
  }
  if (id !== LEGACY_DESTINATION_ID || value['label'] !== undefined) {
    throw new Error('A publish destination is named by its label.');
  }
  const name = text(value['name']);
  return destinationLabelProblem(name, []) === 'reserved' ? LEGACY_LABEL : name;
}

export function parseDestinationLabel(input: unknown): string {
  const value = text(input).trim();
  if (destinationLabelProblem(value, []) !== undefined) {
    throw new Error('A destination label has 1 to 60 characters, no slashes, and is not Production or GitHub.');
  }
  assert(destinationLabelKey(value) !== '', 'A parsed label has words to show');
  return value;
}

export function parseDestinationTarget(input: unknown): DestinationTarget {
  const value = record(input);
  const kind = value['kind'];
  switch (kind) {
    case 'cloudflare-environment':
      requireKeys(value, ['kind', 'environment']);
      return { kind, environment: parseEnvironmentName(value['environment']) };
    case 'cloudflare-worker':
      requireKeys(value, ['kind', 'project']);
      return { kind, project: parseWorkerName(value['project']) };
    case 'cloudflare-pages':
    case 'github-branch':
    case 'link':
      requireKeys(value, ['kind', 'branch']);
      return { kind, branch: parseDestinationBranch(value['branch']) };
    case 'vercel':
      requireKeys(value, ['kind']);
      return { kind };
    case 'netlify':
      requireKeys(value, ['kind', 'alias']);
      return { kind, alias: parseNetlifyAlias(value['alias']) };
    case 'host':
      requireKeys(value, ['kind', 'hosting']);
      return { kind, hosting: parseOwnHosting(value['hosting']) };
    case 'script':
      requireKeys(value, ['kind', 'script']);
      return { kind, script: scriptName(value['script']) };
    default:
      throw new Error('Unknown publish destination kind.');
  }
}

const HOSTING_KEYS = {
  cloudflare: ['provider', 'accountId', 'project', 'branch', 'directory'],
  'cloudflare-workers': ['provider', 'accountId', 'project'],
  vercel: ['provider', 'organizationId', 'projectId'],
  netlify: ['provider', 'siteId'],
} as const satisfies Record<OwnHosting['provider'], readonly string[]>;

function parseOwnHosting(input: unknown): OwnHosting {
  const hosting = parseHosting(input);
  if (hosting.provider === 'none') {
    throw new Error('A destination with its own host names Cloudflare, Vercel or Netlify.');
  }
  requireKeys(record(input), HOSTING_KEYS[hosting.provider]);
  if (hosting.provider === 'cloudflare-workers') {
    assert(parseWorkerName(hosting.project) === hosting.project, 'A Worker name is used as it is saved');
  }
  return hosting;
}

function requireKeys(value: Readonly<Record<string, unknown>>, allowed: readonly string[]): void {
  if (Object.keys(value).some((key) => !allowed.includes(key))) {
    throw new Error('Publish destinations hold a setting Stacki does not know. A deploy link is never saved in this file.');
  }
}

function scriptName(input: unknown): string {
  const value = text(input);
  if (!isPublishScriptName(value)) {
    throw new Error('Publish identifiers must be nonempty names, not commands.');
  }
  return value;
}

function scriptNames(input: unknown): readonly string[] {
  const values = list(scriptName)(input);
  if (values.length > DESTINATION_LIMITS.hooksMax) {
    throw new Error('Use at most eight scripts per publish hook.');
  }
  return values;
}

function parseEnvironmentName(input: unknown): string {
  const value = text(input);
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,62}$/.test(value)) {
    throw new Error('A Wrangler environment is a short name.');
  }
  return value;
}

function parseWorkerName(input: unknown): string {
  const value = text(input);
  if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(value)) {
    throw new Error('A Worker name uses lowercase letters, numbers and hyphens.');
  }
  return value;
}

export function parseDestinationBranch(input: unknown): string {
  const value = text(input);
  const part = '[a-zA-Z0-9](?:[a-zA-Z0-9_.-]*[a-zA-Z0-9_-])?';
  if (value.length > DESTINATION_LIMITS.branchCharsMax || !new RegExp(`^${part}(?:/${part})*$`).test(value)) {
    throw new Error('Enter a branch name such as staging.');
  }
  if (value.includes('..') || value.endsWith('.lock') || value.startsWith('refs/')) {
    throw new Error('Enter a branch name such as staging.');
  }
  return value;
}

function parseNetlifyAlias(input: unknown): string {
  const value = text(input);
  if (value.length > DESTINATION_LIMITS.netlifyAliasCharsMax || !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(value)) {
    throw new Error('A Netlify alias uses lowercase letters, numbers and hyphens, at most 37 characters.');
  }
  return value;
}

function parseDestinationSiteURL(input: unknown): string {
  try {
    return parsePublishedSiteURL(input);
  } catch {
    throw new Error('The site address must be like https://example.com, with no path.');
  }
}

export function destinationBuildsLocally(target: DestinationTarget): boolean {
  switch (target.kind) {
    case 'cloudflare-environment':
    case 'cloudflare-worker':
    case 'cloudflare-pages':
    case 'netlify':
    case 'script':
      return true;
    case 'host':
      return target.hosting.provider !== 'vercel';
    case 'vercel':
    case 'github-branch':
    case 'link':
      return false;
  }
}

export function destinationBranch(target: DestinationTarget): string | undefined {
  return target.kind === 'github-branch' || target.kind === 'link' ? target.branch : undefined;
}

export function destinationProvider(target: DestinationTarget): OwnHosting['provider'] | 'custom' {
  switch (target.kind) {
    case 'cloudflare-environment':
    case 'cloudflare-worker':
      return 'cloudflare-workers';
    case 'cloudflare-pages':
      return 'cloudflare';
    case 'vercel':
    case 'netlify':
      return target.kind;
    case 'host':
      return target.hosting.provider;
    case 'github-branch':
    case 'script':
    case 'link':
      return 'custom';
  }
}
