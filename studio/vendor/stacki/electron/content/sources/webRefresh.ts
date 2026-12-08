import fs from 'node:fs';
import path from 'node:path';

import { assert } from '../../../shared/core/assert';
import { toRecord } from '../../../shared/core/record';
import type { WebSourceInfo } from '../../../shared/properties/cmsSources/collectionSource';
import type { RecognizedSource } from '../../../shared/properties/cmsSources/loaderRecognition';
import { DescribedError } from '../../../shared/properties/describedError';
import { described } from '../../../shared/properties/i18n/messageRef';
import { feedRowsOf } from './feed/feedEntries';
import { restRowsOf } from './rest/restRecognition';
import { readSheetState } from './sheet/sheetState';

export const WEB_REFRESH_LIMITS = {
  refreshIntervalMsMin: 30_000,
  refreshTimesMax: 64,
  noteBytesMax: 1024,
} as const satisfies Record<string, number>;

const NOTE_FOLDER = '.stacki/preview/sources';
const NOTE_VERSION = 1;

const refreshTimes = new Map<string, number>();

export function claimRefreshTurn(projectPath: string, collection: string, nowMs: number): void {
  assert(path.isAbsolute(projectPath), 'A refresh turn is claimed in a project by its full path');
  assert(Number.isSafeInteger(nowMs), 'A refresh turn has a time');
  const key = `${projectPath}\u0000${collection}`;
  const last = refreshTimes.get(key);
  if (last !== undefined && nowMs - last < WEB_REFRESH_LIMITS.refreshIntervalMsMin) {
    const seconds = Math.ceil((WEB_REFRESH_LIMITS.refreshIntervalMsMin - (nowMs - last)) / 1000);
    throw new DescribedError(described('cmsSources.refresh.tooSoon', { seconds }));
  }
  noteRefreshTurn(projectPath, collection, nowMs);
}

export function noteRefreshTurn(projectPath: string, collection: string, nowMs: number): void {
  assert(Number.isSafeInteger(nowMs), 'A refresh turn has a time');
  const key = `${projectPath}\u0000${collection}`;
  refreshTimes.delete(key);
  refreshTimes.set(key, nowMs);
  for (const oldest of refreshTimes.keys()) {
    if (refreshTimes.size <= WEB_REFRESH_LIMITS.refreshTimesMax) {
      break;
    }
    refreshTimes.delete(oldest);
  }
  assert(refreshTimes.size <= WEB_REFRESH_LIMITS.refreshTimesMax, 'The refresh times stay bounded');
}

export function forgetRefreshTurns(): void {
  refreshTimes.clear();
}

export function webSourceInfoOf(projectPath: string, collection: string, recognized: RecognizedSource): WebSourceInfo | undefined {
  assert(path.isAbsolute(projectPath), 'A web source is read in a project by its full path');
  switch (recognized.kind) {
    case 'sheet-link': {
      const state = readSheetState(projectPath, collection);
      return { url: recognized.config.url, fetchedAtMs: state.fetchedAtMs, stale: state.failedAtMs !== undefined };
    }
    case 'rest-api': {
      const rows = restRowsOf(projectPath, collection, recognized.config).rows;
      return { url: recognized.config.url, fetchedAtMs: rows?.fetchedAtMs, stale: rows?.failedAtMs !== undefined };
    }
    case 'rss-feed': {
      const fetchedAtMs = feedRowsOf(projectPath, collection, recognized.config)?.fetchedAtMs;
      const failedAtMs = readFailureNote(projectPath, collection);
      const stale = failedAtMs !== undefined && (fetchedAtMs === undefined || failedAtMs >= fetchedAtMs);
      return { url: recognized.config.url, fetchedAtMs, stale };
    }
    case 'content-collection':
    case 'data-file':
    case 'csv-file':
    case 'code-loader':
    case 'unlisted':
      return undefined;
    default: {
      const exhaustive: never = recognized;
      return exhaustive;
    }
  }
}

export function noteFeedFailure(projectPath: string, collection: string, failedAtMs: number): void {
  assert(Number.isSafeInteger(failedAtMs), 'A failure has a time');
  const text = JSON.stringify({ version: NOTE_VERSION, failedAtMs });
  assert(text.length <= WEB_REFRESH_LIMITS.noteBytesMax, 'A failure note stays small');
  writeNote(projectPath, collection, text);
}

export function clearFeedFailure(projectPath: string, collection: string): void {
  try {
    fs.rmSync(notePath(projectPath, collection), { force: true });
  } catch {
  }
}

function readFailureNote(projectPath: string, collection: string): number | undefined {
  let raw: string;
  try {
    const file = notePath(projectPath, collection);
    if (fs.statSync(file).size > WEB_REFRESH_LIMITS.noteBytesMax) {
      return undefined;
    }
    raw = fs.readFileSync(file, 'utf8');
  } catch {
    return undefined;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return undefined;
  }
  const value = toRecord(parsed);
  if (value?.['version'] !== NOTE_VERSION) {
    return undefined;
  }
  const failedAtMs = value['failedAtMs'];
  return typeof failedAtMs === 'number' && Number.isSafeInteger(failedAtMs) && failedAtMs > 0 ? failedAtMs : undefined;
}

function writeNote(projectPath: string, collection: string, text: string): void {
  const absolute = notePath(projectPath, collection);
  fs.mkdirSync(path.dirname(absolute), { recursive: true });
  const temporary = `${absolute}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, text);
  fs.renameSync(temporary, absolute);
}

function notePath(projectPath: string, collection: string): string {
  assert(/^[A-Za-z_][\w.-]{0,127}$/.test(collection), 'A failure note is named by its collection');
  const absolute = path.join(projectPath, NOTE_FOLDER, `${collection}.refresh-failed.json`);
  assert(absolute.startsWith(`${path.resolve(projectPath)}${path.sep}`), 'A failure note is inside its project');
  return absolute;
}
