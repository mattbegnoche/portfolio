import { assert } from '../../shared/core/assert';

export interface GitHubCLIVersion {
  readonly major: number;
  readonly minor: number;
  readonly patch: number;
}

export const GITHUB_CLI_MULTI_ACCOUNT_VERSION: GitHubCLIVersion = { major: 2, minor: 40, patch: 0 };

const VERSION_OUTPUT_CHARS_MAX = 4096;
const VERSION_LINE = /^gh version (\d{1,4})\.(\d{1,4})\.(\d{1,4})(?![\d.])/;

export function parseGitHubCLIVersion(output: string): GitHubCLIVersion | undefined {
  if (output.length > VERSION_OUTPUT_CHARS_MAX) {
    return undefined;
  }
  const firstLine = output.split('\n', 1)[0] ?? '';
  const match = VERSION_LINE.exec(firstLine.trim());
  if (match === null) {
    return undefined;
  }
  const [, major, minor, patch] = match;
  if (major === undefined || minor === undefined || patch === undefined) {
    return undefined;
  }
  const version = { major: Number(major), minor: Number(minor), patch: Number(patch) };
  assert(Number.isSafeInteger(version.major), 'The major version is a safe integer');
  assert(Number.isSafeInteger(version.minor), 'The minor version is a safe integer');
  assert(Number.isSafeInteger(version.patch), 'The patch version is a safe integer');
  return version;
}

export function githubCLITooOld(version: GitHubCLIVersion): boolean {
  const minimum = GITHUB_CLI_MULTI_ACCOUNT_VERSION;
  if (version.major !== minimum.major) {
    return version.major < minimum.major;
  }
  if (version.minor !== minimum.minor) {
    return version.minor < minimum.minor;
  }
  return version.patch < minimum.patch;
}
