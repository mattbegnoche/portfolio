import { createHash } from 'node:crypto';
import { assert } from '../../shared/core/assert';
import { record, text } from '../../shared/core/boundary';
import { toArray } from '../../shared/core/record';
import { ReferencedError } from '../../shared/properties/i18n/referencedError';
import {
  APP_GITHUB_CHOICE_LIMITS,
  APP_LIMITS,
  rateLimitMessage,
  type AppGitHubSource,
  type AppRelease,
  type AppRepository,
} from '../../shared/properties/apps';

export type GitHubFetch = (url: string, init: RequestInit) => Promise<Response>;

export const APP_GITHUB_LIMITS = {
  replyBytesMax: 4 * 1024 * 1024,
  assetsMax: 200,
  redirectsMax: 4,
  requestMsMax: 30_000,
  repositoryPagesMax: 3,
  searchResultsMax: 100,
  searchOwnersMax: 300,
  topicsMax: 20,
} as const satisfies Record<string, number>;

const API_ORIGIN = 'https://api.github.com';
const GITHUB_ORIGIN = 'https://github.com';
const DOWNLOAD_HOSTS: ReadonlySet<string> = new Set(['api.github.com', 'github.com', 'objects.githubusercontent.com', 'release-assets.githubusercontent.com']);

export interface ReleaseAsset {
  readonly tag: string;
  readonly name: string;
  readonly sizeBytes: number;
  readonly url: string;
  readonly sha256: string | undefined;
  readonly repository: string;
}

export interface DownloadedAsset {
  readonly asset: ReleaseAsset;
  readonly bytes: Uint8Array;
  readonly sha256: string;
}

export async function releaseAsset(
  fetcher: GitHubFetch,
  source: AppGitHubSource,
  options: { readonly tag?: string | undefined; readonly token?: string | undefined },
): Promise<ReleaseAsset> {
  const repository = `${encodeURIComponent(source.owner)}/${encodeURIComponent(source.repository)}`;
  const which = options.tag === undefined ? 'latest' : `tags/${encodeURIComponent(options.tag)}`;
  const response = await apiGet(fetcher, `${API_ORIGIN}/repos/${repository}/releases/${which}`, options.token);
  if (response.status === 404) {
    throw new ReferencedError('apps.error.gitHubNoRelease', { repository: `${source.owner}/${source.repository}` });
  }
  if (!response.ok) {
    throw apiRefusal(response, `${source.owner}/${source.repository}`, 'apps.error.gitHubAnsweredRelease');
  }
  const release = record(await readJSON(response));
  const tag = text(release['tag_name']);
  if (tag.length === 0 || tag.length > APP_LIMITS.tagCharsMax) {
    throw new ReferencedError('apps.error.releaseNoTag');
  }
  const assets = toArray(release['assets']) ?? [];
  if (assets.length > APP_GITHUB_LIMITS.assetsMax) {
    throw new ReferencedError('apps.error.releaseTooManyAssets');
  }
  const found = assets.map((asset) => record(asset)).find((asset) => asset['name'] === source.asset);
  if (found === undefined) {
    throw new ReferencedError('apps.error.releaseNoAsset', { tag, asset: source.asset });
  }
  return parseAsset(found, tag, source);
}

export async function listReleases(fetcher: GitHubFetch, owner: string, repository: string, token: string | undefined): Promise<readonly AppRelease[]> {
  const url = `${API_ORIGIN}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repository)}/releases?per_page=${APP_GITHUB_CHOICE_LIMITS.releasesMax}`;
  const response = await apiGet(fetcher, url, token);
  if (response.status === 404) {
    throw new ReferencedError('apps.error.repositoryNotFound', { repository: `${owner}/${repository}` });
  }
  if (!response.ok) {
    throw apiRefusal(response, `${owner}/${repository}`, 'apps.error.gitHubAnsweredReleases');
  }
  const items = toArray(await readJSON(response)) ?? [];
  const releases = items.slice(0, APP_GITHUB_CHOICE_LIMITS.releasesMax).flatMap((item) => {
    const release = record(item);
    if (release['draft'] === true) {
      return [];
    }
    const assets = (toArray(release['assets']) ?? []).slice(0, APP_GITHUB_CHOICE_LIMITS.assetsMax).map((asset) => {
      const fields = record(asset);
      return { name: text(fields['name']), sizeBytes: typeof fields['size'] === 'number' ? fields['size'] : 0 };
    });
    return [
      {
        tag: text(release['tag_name']),
        name: typeof release['name'] === 'string' ? release['name'] : '',
        publishedAt: text(release['published_at'] ?? release['created_at']),
        prerelease: release['prerelease'] === true,
        assets,
      },
    ];
  });
  assert(releases.length <= APP_GITHUB_CHOICE_LIMITS.releasesMax, 'Releases are bounded');
  return releases;
}

export async function repositoryVisibility(fetcher: GitHubFetch, owner: string, repository: string, token: string | undefined): Promise<'private' | 'public'> {
  const url = `${API_ORIGIN}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repository)}`;
  const response = await apiGet(fetcher, url, token);
  if (!response.ok) {
    throw new ReferencedError('apps.error.gitHubAnsweredRepository', { status: response.status, repository: `${owner}/${repository}` });
  }
  const isPrivate = record(await readJSON(response))['private'];
  if (typeof isPrivate !== 'boolean') {
    throw new ReferencedError('apps.error.privateUnknown', { repository: `${owner}/${repository}` });
  }
  return isPrivate ? 'private' : 'public';
}

export const STACKI_APP_TOPIC = 'stacki-app';
const SEARCH_QUERY_CHARS_MAX = 256;

export interface RepositoryOwner {
  readonly login: string;
  readonly kind: 'user' | 'organization';
}

export function stackiAppSearchQuery(owners: readonly RepositoryOwner[]): string {
  assert(owners.length > 0, 'A tagged-repository search names at least one owner');
  let query = `topic:${STACKI_APP_TOPIC}`;
  const seen = new Set<string>();
  for (const owner of owners.slice(0, APP_GITHUB_LIMITS.searchOwnersMax)) {
    assert(owner.login.length > 0, 'An owner login is never empty');
    const key = owner.login.toLowerCase();
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    const next = `${query} ${owner.kind === 'user' ? 'user' : 'org'}:${owner.login}`;
    if (next.length <= SEARCH_QUERY_CHARS_MAX) {
      query = next;
    }
  }
  assert(query.length <= SEARCH_QUERY_CHARS_MAX, 'The search query fits GitHub’s limit');
  return query;
}

export async function listRepositories(fetcher: GitHubFetch, token: string, login: string): Promise<readonly AppRepository[]> {
  assert(login.length > 0, 'The account login is known');
  const listed = await listAccountRepositories(fetcher, token);
  const owners: RepositoryOwner[] = [{ login, kind: 'user' }];
  for (const entry of listed) {
    if (entry.ownerKind === 'organization') {
      owners.push({ login: entry.repository.owner, kind: 'organization' });
    }
  }
  const tagged = await searchStackiApps(fetcher, token, stackiAppSearchQuery(owners));
  const keyOf = (repository: AppRepository) => `${repository.owner}/${repository.name}`.toLowerCase();
  const taggedKeys = new Set(tagged.map(keyOf));
  const repositories: AppRepository[] = listed.map((entry) =>
    taggedKeys.has(keyOf(entry.repository)) ? { ...entry.repository, stackiApp: true } : entry.repository,
  );
  const listedKeys = new Set(repositories.map(keyOf));
  for (const repository of tagged) {
    if (repositories.length < APP_GITHUB_CHOICE_LIMITS.repositoriesMax) {
      if (!listedKeys.has(keyOf(repository))) {
        repositories.push(repository);
      }
    }
  }
  assert(repositories.length <= APP_GITHUB_CHOICE_LIMITS.repositoriesMax, 'Repositories are bounded');
  assert(repositories.length >= listed.length, 'Marking keeps every listed repository');
  return repositories;
}

interface ListedRepository {
  readonly repository: AppRepository;
  readonly ownerKind: RepositoryOwner['kind'];
}

async function listAccountRepositories(fetcher: GitHubFetch, token: string): Promise<readonly ListedRepository[]> {
  const repositories: ListedRepository[] = [];
  for (let page = 1; page <= APP_GITHUB_LIMITS.repositoryPagesMax; page += 1) {
    const url = `${API_ORIGIN}/user/repos?per_page=100&page=${page}&sort=updated&affiliation=owner,collaborator,organization_member`;
    const response = await apiGet(fetcher, url, token);
    if (!response.ok) {
      const limited = rateLimitReset(response);
      if (limited !== undefined) {
        throw new Error(rateLimitMessage(limited.resetAtMs));
      }
      throw new ReferencedError('apps.error.gitHubAnsweredAccountRepositories', { status: response.status });
    }
    const items = toArray(await readJSON(response)) ?? [];
    for (const item of items.slice(0, 100)) {
      const value = record(item);
      const owner = record(value['owner']);
      repositories.push({ repository: repositoryOf(value), ownerKind: owner['type'] === 'Organization' ? 'organization' : 'user' });
    }
    if (items.length < 100) {
      break;
    }
  }
  assert(repositories.length <= APP_GITHUB_CHOICE_LIMITS.repositoriesMax, 'Listed repositories are bounded');
  return repositories;
}

async function searchStackiApps(fetcher: GitHubFetch, token: string, query: string): Promise<readonly AppRepository[]> {
  assert(query.startsWith(`topic:${STACKI_APP_TOPIC}`), 'The search is for the Stacki app topic');
  const url = `${API_ORIGIN}/search/repositories?q=${encodeURIComponent(query)}&sort=updated&order=desc&per_page=${APP_GITHUB_LIMITS.searchResultsMax}`;
  const response = await apiGet(fetcher, url, token);
  if (!response.ok) {
    return [];
  }
  const items = toArray(record(await readJSON(response))['items']) ?? [];
  const found = items.slice(0, APP_GITHUB_LIMITS.searchResultsMax).map((item) => ({ ...repositoryOf(record(item)), stackiApp: true }));
  assert(found.length <= APP_GITHUB_LIMITS.searchResultsMax, 'Search results are bounded');
  return found;
}

export function rateLimitReset(
  response: Pick<Response, 'status' | 'headers'>,
  nowMs: number = Date.now(),
): { readonly resetAtMs: number | undefined } | undefined {
  const limited = response.status === 429 ? true : response.status === 403 ? response.headers.get('x-ratelimit-remaining') === '0' : false;
  if (limited) {
    const resetSeconds = Number(response.headers.get('x-ratelimit-reset') ?? Number.NaN);
    if (Number.isSafeInteger(resetSeconds) && resetSeconds > 0) {
      return { resetAtMs: resetSeconds * 1000 };
    }
    const retrySeconds = Number(response.headers.get('retry-after') ?? Number.NaN);
    if (Number.isSafeInteger(retrySeconds) && retrySeconds >= 0) {
      return { resetAtMs: nowMs + retrySeconds * 1000 };
    }
    return { resetAtMs: undefined };
  }
  return undefined;
}

function repositoryOf(value: Readonly<Record<string, unknown>>): AppRepository {
  const topics = toArray(value['topics']) ?? [];
  return {
    owner: text(record(value['owner'])['login']),
    name: text(value['name']),
    private: value['private'] === true,
    updatedAt: text(value['pushed_at'] ?? value['updated_at']),
    stackiApp: topics.slice(0, APP_GITHUB_LIMITS.topicsMax).includes(STACKI_APP_TOPIC),
    organization: record(value['owner'])['type'] === 'Organization',
  };
}

function apiGet(fetcher: GitHubFetch, url: string, token: string | undefined): Promise<Response> {
  assert(url.startsWith(`${API_ORIGIN}/`), 'Only GitHub’s API is read with a token');
  return fetcher(url, {
    headers: {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'Stacki',
      ...(token === undefined ? {} : { Authorization: `Bearer ${token}` }),
    },
    redirect: 'error',
    signal: AbortSignal.timeout(APP_GITHUB_LIMITS.requestMsMax),
  });
}

async function readJSON(response: Response): Promise<unknown> {
  const body = await readBounded(response, APP_GITHUB_LIMITS.replyBytesMax);
  const parsed: unknown = JSON.parse(new TextDecoder().decode(body));
  return parsed;
}

function parseAsset(asset: Readonly<Record<string, unknown>>, tag: string, source: AppGitHubSource): ReleaseAsset {
  const sizeBytes = asset['size'];
  if (typeof sizeBytes !== 'number' || !Number.isSafeInteger(sizeBytes) || sizeBytes <= 0) {
    throw new ReferencedError('apps.error.assetNoSize');
  }
  if (sizeBytes > APP_LIMITS.archiveBytesMax) {
    throw new ReferencedError('apps.error.assetTooBig', { asset: source.asset, bytes: sizeBytes, max: APP_LIMITS.archiveBytesMax });
  }
  const url = text(asset['url']);
  const expected = `${API_ORIGIN}/repos/${source.owner}/${source.repository}/releases/assets/`;
  if (!url.toLowerCase().startsWith(expected.toLowerCase())) {
    throw new ReferencedError('apps.error.assetWrongRepository');
  }
  const digest = asset['digest'];
  let sha256: string | undefined;
  if (typeof digest === 'string' && digest.startsWith('sha256:')) {
    sha256 = digest.slice('sha256:'.length).toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(sha256)) {
      throw new ReferencedError('apps.error.digestMalformed');
    }
  }
  return { tag, name: source.asset, sizeBytes, url, sha256, repository: `${source.owner}/${source.repository}` };
}

export async function downloadReleaseAsset(fetcher: GitHubFetch, asset: ReleaseAsset, token: string | undefined): Promise<DownloadedAsset> {
  const bytes = await followDownload(fetcher, asset.url, { token, bytesMax: asset.sizeBytes, repository: asset.repository });
  if (bytes.byteLength !== asset.sizeBytes) {
    throw new ReferencedError('apps.error.downloadSizeMismatch', { actual: bytes.byteLength, expected: asset.sizeBytes });
  }
  const sha256 = sha256Hex(bytes);
  if (asset.sha256 !== undefined && asset.sha256 !== sha256) {
    throw new ReferencedError('apps.error.downloadDigestMismatch');
  }
  return { asset, bytes, sha256 };
}

export type PinnedDownload =
  | { readonly kind: 'downloaded'; readonly url: string; readonly bytes: Uint8Array; readonly sha256: string }
  | { readonly kind: 'digest-mismatch' }
  | { readonly kind: 'unavailable'; readonly reason: string };

export async function downloadPinnedAsset(
  fetcher: GitHubFetch,
  source: AppGitHubSource,
  pin: { readonly tag: string; readonly sha256: string },
): Promise<PinnedDownload> {
  assert(source.account === undefined, 'A pinned download is public and carries no account');
  assert(/^[0-9a-f]{64}$/.test(pin.sha256), 'A pinned download has a SHA-256 to match');
  for (const segment of [source.owner, source.repository, source.asset]) {
    assert(segment.length > 0, 'A download path segment is never empty');
    assert(!segment.includes('/'), 'A download path segment holds no slash');
    assert(segment !== '.', 'A download path segment is not a dot segment');
    assert(segment !== '..', 'A download path segment is not a parent segment');
  }
  if (!isPathSegment(pin.tag)) {
    return { kind: 'unavailable', reason: 'The tag is not one path segment' };
  }
  const path = [source.owner, source.repository, 'releases', 'download', pin.tag, source.asset].map((segment) => encodeURIComponent(segment)).join('/');
  const url = `${GITHUB_ORIGIN}/${path}`;
  let bytes: Uint8Array;
  try {
    bytes = await followDownload(fetcher, url, {
      token: undefined,
      bytesMax: APP_LIMITS.archiveBytesMax,
      repository: `${source.owner}/${source.repository}`,
    });
  } catch (error: unknown) {
    if (error instanceof ReferencedError) {
      return { kind: 'unavailable', reason: error.message };
    }
    if (error instanceof TypeError) {
      return { kind: 'unavailable', reason: error.message };
    }
    if (error instanceof DOMException) {
      return { kind: 'unavailable', reason: error.name };
    }
    throw error;
  }
  assert(bytes.byteLength <= APP_LIMITS.archiveBytesMax, 'A pinned download is bounded');
  const sha256 = sha256Hex(bytes);
  if (sha256 === pin.sha256) {
    return { kind: 'downloaded', url, bytes, sha256 };
  }
  return { kind: 'digest-mismatch' };
}

function isPathSegment(value: string): boolean {
  if (value.length === 0) {
    return false;
  }
  if (value.includes('/')) {
    return false;
  }
  if (value === '.') {
    return false;
  }
  return value !== '..';
}

async function followDownload(
  fetcher: GitHubFetch,
  start: string,
  options: { readonly token: string | undefined; readonly bytesMax: number; readonly repository: string },
): Promise<Uint8Array> {
  let url = start;
  for (let hop = 0; hop <= APP_GITHUB_LIMITS.redirectsMax; hop += 1) {
    const host = assertDownloadHost(url);
    const authorization = options.token !== undefined && host === 'api.github.com' ? { Authorization: `Bearer ${options.token}` } : {};
    const response = await fetcher(url, {
      headers: { Accept: 'application/octet-stream', 'User-Agent': 'Stacki', ...authorization },
      redirect: 'manual',
      signal: AbortSignal.timeout(APP_GITHUB_LIMITS.requestMsMax),
    });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location') ?? undefined;
      if (location === undefined) {
        throw new ReferencedError('apps.error.downloadRedirectNowhere');
      }
      url = new URL(location, url).toString();
      continue;
    }
    if (!response.ok) {
      throw downloadRefusal(response, host, options.repository);
    }
    return readBounded(response, options.bytesMax);
  }
  throw new ReferencedError('apps.error.downloadRedirectedTooMany');
}

function apiRefusal(
  response: Response,
  repository: string,
  otherwise: 'apps.error.gitHubAnsweredRelease' | 'apps.error.gitHubAnsweredReleases',
): ReferencedError {
  const limited = rateLimitReset(response);
  if (limited !== undefined) {
    return rateLimitError(repository, limited.resetAtMs);
  }
  if (response.status === 403) {
    return new ReferencedError('apps.error.hostRefused', { host: 'api.github.com', repository });
  }
  return new ReferencedError(otherwise, { status: response.status, repository });
}

function downloadRefusal(response: Response, host: string, repository: string): ReferencedError {
  assert(DOWNLOAD_HOSTS.has(host), 'Only a GitHub host is named in a refusal');
  const limited = rateLimitReset(response);
  if (limited !== undefined) {
    return rateLimitError(repository, limited.resetAtMs);
  }
  if (response.status === 403) {
    return new ReferencedError('apps.error.hostRefused', { host, repository });
  }
  return new ReferencedError('apps.error.downloadStatus', { status: response.status });
}

export function rateLimitError(repository: string, resetAtMs: number | undefined): ReferencedError {
  if (resetAtMs === undefined) {
    return new ReferencedError('apps.error.gitHubRateLimited', { repository });
  }
  assert(Number.isSafeInteger(resetAtMs), 'A rate-limit reset is a whole millisecond time');
  const time = `${new Date(resetAtMs).toISOString().slice(0, 16).replace('T', ' ')} UTC`;
  return new ReferencedError('apps.error.gitHubRateLimitedUntil', { repository, time });
}

function assertDownloadHost(url: string): string {
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:') {
    throw new ReferencedError('apps.error.downloadHTTPSOnly');
  }
  if (!DOWNLOAD_HOSTS.has(parsed.hostname)) {
    throw new ReferencedError('apps.error.downloadNotGitHub', { host: parsed.hostname });
  }
  assert(parsed.username === '', 'A download URL carries no credentials');
  return parsed.hostname;
}

export async function readBounded(response: Response, bytesMax: number): Promise<Uint8Array> {
  const stated = Number(response.headers.get('content-length') ?? '0');
  if (Number.isFinite(stated) && stated > bytesMax) {
    throw new ReferencedError('apps.error.responseTooLarge', { max: bytesMax });
  }
  const reader = response.body?.getReader();
  if (reader === undefined) {
    return new Uint8Array(0);
  }
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (let reads = 0; reads <= bytesMax + 1; reads += 1) {
    const read: unknown = await reader.read();
    const result = record(read);
    if (result['done'] === true) {
      break;
    }
    const chunk = result['value'];
    if (!(chunk instanceof Uint8Array)) {
      throw new ReferencedError('apps.error.responseNotBytes');
    }
    total += chunk.byteLength;
    if (total > bytesMax) {
      await reader.cancel();
      throw new ReferencedError('apps.error.responseTooLarge', { max: bytesMax });
    }
    chunks.push(chunk);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  assert(offset === total, 'Every chunk was copied');
  return bytes;
}

export function sha256Hex(bytes: Uint8Array): string {
  const digest = createHash('sha256').update(bytes).digest('hex');
  assert(digest.length === 64, 'A SHA-256 is 64 hex characters');
  return digest;
}
