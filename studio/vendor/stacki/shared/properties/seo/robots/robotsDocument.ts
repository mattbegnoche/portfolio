import { assert } from '../../../core/assert';
import { SEO_LIMITS } from '../seoLimits';

export interface RobotsLine {
  readonly raw: string;
  readonly end: string;
  readonly field: string | undefined;
  readonly value: string;
}

export interface RobotsDocument {
  readonly mark: string;
  readonly lines: readonly RobotsLine[];
}

export interface RobotsAgentLine {
  readonly line: number;
  readonly name: string;
}

export interface RobotsRule {
  readonly line: number;
  readonly kind: 'allow' | 'disallow';
  readonly path: string;
}

export interface RobotsOtherLine {
  readonly line: number;
  readonly field: string;
  readonly value: string;
}

export interface RobotsGroup {
  readonly agents: readonly RobotsAgentLine[];
  readonly rules: readonly RobotsRule[];
  readonly others: readonly RobotsOtherLine[];
}

export interface RobotsOutline {
  readonly groups: readonly RobotsGroup[];
  readonly sitemaps: readonly { readonly line: number; readonly url: string }[];
  readonly loose: readonly RobotsOtherLine[];
  readonly unreadable: readonly number[];
}

const AGENT_FIELDS: ReadonlySet<string> = new Set(['user-agent', 'useragent']);
const SITEMAP_FIELDS: ReadonlySet<string> = new Set(['sitemap', 'site-map']);

export function readRobotsLine(raw: string, end: string): RobotsLine {
  const comment = raw.indexOf('#');
  const body = comment < 0 ? raw : raw.slice(0, comment);
  const match = /^\s*([A-Za-z][A-Za-z0-9_-]*)\s*:(.*)$/.exec(body);
  if (match === null) {
    return { raw, end, field: undefined, value: '' };
  }
  const [, field = '', value = ''] = match;
  assert(field.length > 0, 'A directive has a name');
  return { raw, end, field: field.toLowerCase(), value: value.trim() };
}

export function parseRobots(source: string): RobotsDocument {
  assert(source.length <= SEO_LIMITS.fileCharsMax, 'A robots.txt is within its size limit');
  const mark = source.charCodeAt(0) === 0xfeff ? '\uFEFF' : '';
  const body = source.slice(mark.length);
  const lines: RobotsLine[] = [];
  const pattern = /([^\r\n]*)(\r\n|\n|\r|$)/g;
  for (let match = pattern.exec(body); match !== null; match = pattern.exec(body)) {
    const [whole, raw = '', end = ''] = match;
    if (whole.length === 0) {
      break;
    }
    lines.push(readRobotsLine(raw, end));
    if (lines.length > SEO_LIMITS.robotsLinesMax) {
      throw new Error('The robots.txt has too many lines to edit visually');
    }
  }
  return { mark, lines };
}

export function printRobots(document: RobotsDocument): string {
  assert(
    document.lines.every((line) => !/[\r\n]/.test(line.raw)),
    'A line holds no line break of its own',
  );
  return document.mark + document.lines.map((line) => line.raw + line.end).join('');
}

interface OpenGroup {
  readonly agents: RobotsAgentLine[];
  readonly rules: RobotsRule[];
  readonly others: RobotsOtherLine[];
}

export function outlineRobots(document: RobotsDocument): RobotsOutline {
  assert(document.lines.length <= SEO_LIMITS.robotsLinesMax * 2, 'An outlined document is bounded');
  const groups: OpenGroup[] = [];
  const sitemaps: { line: number; url: string }[] = [];
  const loose: RobotsOtherLine[] = [];
  const unreadable: number[] = [];
  let group: OpenGroup | undefined;
  let collectingAgents = false;
  for (const [line, entry] of document.lines.entries()) {
    const field = entry.field;
    if (field === undefined) {
      const trimmed = entry.raw.trim();
      if (trimmed.length > 0 && !trimmed.startsWith('#')) {
        unreadable.push(line);
      }
    } else if (AGENT_FIELDS.has(field)) {
      if (group === undefined || !collectingAgents) {
        group = { agents: [], rules: [], others: [] };
        groups.push(group);
        collectingAgents = true;
      }
      group.agents.push({ line, name: entry.value });
    } else if (SITEMAP_FIELDS.has(field)) {
      sitemaps.push({ line, url: entry.value });
    } else if (group === undefined) {
      loose.push({ line, field, value: entry.value });
    } else {
      collectingAgents = false;
      if (field === 'allow' || field === 'disallow') {
        group.rules.push({ line, kind: field, path: entry.value });
      } else {
        group.others.push({ line, field, value: entry.value });
      }
    }
  }
  assert(
    groups.every((each) => each.agents.length > 0),
    'Every group names a crawler',
  );
  return { groups, sitemaps, loose, unreadable };
}

export function robotsEnding(document: RobotsDocument): string {
  assert(document.lines.length <= SEO_LIMITS.robotsLinesMax * 2, 'A document stays within its line limit');
  let windows = 0;
  let unix = 0;
  for (const line of document.lines) {
    if (line.end === '\r\n') {
      windows += 1;
    } else if (line.end === '\n') {
      unix += 1;
    }
  }
  return windows > unix ? '\r\n' : '\n';
}
