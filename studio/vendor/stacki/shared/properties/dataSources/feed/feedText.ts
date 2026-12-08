import { FEED_LIMITS, feedAssert } from './feedLimits';
import { NAMED_ENTITIES, decodeEntities } from './feedXml';

const HIDDEN_ELEMENTS = ['script', 'style', 'iframe', 'noscript', 'template', 'svg', 'math', 'head', 'object', 'select', 'textarea', 'title'];
const PARAGRAPH_ELEMENTS = [
  'p',
  'div',
  'section',
  'article',
  'aside',
  'header',
  'footer',
  'blockquote',
  'pre',
  'figure',
  'figcaption',
  'table',
  'ul',
  'ol',
  'dl',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'hr',
  'address',
  'details',
  'summary',
  'main',
  'nav',
];
const LINE_ELEMENTS = ['br', 'li', 'tr', 'dt', 'dd', 'td', 'th', 'caption', 'option'];

export function htmlToText(source: string): string {
  const html = source.length > FEED_LIMITS.textCharsMax ? source.slice(0, FEED_LIMITS.textCharsMax) : source;
  feedAssert(html.length <= FEED_LIMITS.textCharsMax, 'HTML to convert is bounded');
  const parts: string[] = [];
  let at = 0;
  for (let steps = 0; at < html.length; steps += 1) {
    feedAssert(steps <= html.length, 'Every step of the HTML reader consumes text');
    const open = html.indexOf('<', at);
    if (open < 0) {
      parts.push(words(html.slice(at)));
      break;
    }
    parts.push(words(html.slice(at, open)));
    at = skipTag(html, open, parts);
  }
  return clipped(tidyBreaks(parts.join('')), FEED_LIMITS.fieldCharsMax);
}

export function plainText(text: string, charsMax: number): string {
  feedAssert(charsMax > 0, 'A text bound is positive');
  return clipped(text.replace(/\s+/g, ' ').trim(), charsMax);
}

export function plainLines(text: string): string {
  const lines = text.split(/\r?\n/).map((line) => line.replace(/[ \t\f\v\u00a0]+/g, ' ').trim());
  return clipped(tidyBreaks(lines.join('\n')), FEED_LIMITS.fieldCharsMax);
}

export function safeLink(raw: string | undefined, base: string | undefined): string | undefined {
  if (raw === undefined) {
    return undefined;
  }
  const trimmed = raw.trim();
  if (trimmed === '' || trimmed.length > FEED_LIMITS.urlCharsMax || /[\s<>"\\]/.test(trimmed)) {
    return undefined;
  }
  let url: URL;
  try {
    url = base === undefined ? new URL(trimmed) : new URL(trimmed, base);
  } catch {
    return undefined;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return undefined;
  }
  if (url.username !== '' || url.password !== '') {
    return undefined;
  }
  const href = url.href;
  return href.length <= FEED_LIMITS.urlCharsMax ? href : undefined;
}

export function feedDate(raw: string | undefined): string | undefined {
  if (raw === undefined) {
    return undefined;
  }
  const text = plainText(raw, 100);
  if (text === '') {
    return undefined;
  }
  const time = isoTime(text) ?? rfc822Time(text);
  return time === undefined ? text : new Date(time).toISOString();
}

export function slugOf(text: string): string {
  const slug = text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug.slice(0, FEED_LIMITS.idCharsMax).replace(/-+$/, '');
}

export function linkSlugOf(link: string): string {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return slugOf(link);
  }
  const names: string[] = [];
  url.searchParams.forEach((_value, name) => names.push(name));
  for (const name of names) {
    if (/^(utm_.*|source|ref|fbclid|gclid|mc_cid|mc_eid)$/i.test(name)) {
      url.searchParams.delete(name);
    }
  }
  const query = slugOf(url.search);
  const last = url.pathname
    .split('/')
    .filter((segment) => segment !== '')
    .at(-1);
  const path = last === undefined ? '' : slugOf(safeDecode(last).replace(/\.[A-Za-z0-9]{1,5}$/, ''));
  const joined = [path, query].filter((part) => part !== '').join('-');
  return joined === '' ? slugOf(url.hostname) : slugOf(joined);
}

export function firstImageOf(html: string | undefined, base: string | undefined): string | undefined {
  if (html === undefined) {
    return undefined;
  }
  const match = /<img\b[^>]{0,2000}?\bsrc\s*=\s*(?:"([^"]{1,2048})"|'([^']{1,2048})')/i.exec(html);
  const source = match?.[1] ?? match?.[2];
  return source === undefined ? undefined : safeLink(decodeEntities(source) ?? source, base);
}


function skipTag(html: string, open: number, parts: string[]): number {
  if (html.startsWith('<!--', open)) {
    const end = html.indexOf('-->', open + 4);
    return end < 0 ? html.length : end + 3;
  }
  const close = html.indexOf('>', open + 1);
  if (close < 0) {
    parts.push(words(html.slice(open)));
    return html.length;
  }
  const match = /^<\/?([A-Za-z][A-Za-z0-9-]{0,40})/.exec(html.slice(open, Math.min(close + 1, open + 44)));
  if (match === null) {
    parts.push(words(html.slice(open, open + 1)));
    return open + 1;
  }
  const name = (match[1] ?? '').toLowerCase();
  const closing = html.charAt(open + 1) === '/';
  if (!closing && HIDDEN_ELEMENTS.includes(name)) {
    const closer = new RegExp('</' + name, 'ig');
    closer.lastIndex = close + 1;
    const end = closer.exec(html)?.index ?? -1;
    if (end < 0) {
      return html.length;
    }
    const after = html.indexOf('>', end);
    return after < 0 ? html.length : after + 1;
  }
  if (PARAGRAPH_ELEMENTS.includes(name)) {
    parts.push('\n\n');
  } else if (LINE_ELEMENTS.includes(name) && !closing) {
    parts.push('\n');
  }
  return close + 1;
}

function words(text: string): string {
  if (text === '') {
    return '';
  }
  const decoded = decodeEntities(text) ?? text;
  feedAssert(NAMED_ENTITIES['amp'] === '&', 'The reference table holds the XML names');
  return decoded.replace(/[\s\u00a0]+/g, ' ');
}

function tidyBreaks(text: string): string {
  return text
    .replace(/[ \t]*\n[ \t]*/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function clipped(text: string, charsMax: number): string {
  if (text.length <= charsMax) {
    return text;
  }
  const cut = /[\uD800-\uDBFF]/.test(text.charAt(charsMax - 1)) ? charsMax - 1 : charsMax;
  return text.slice(0, cut);
}

function safeDecode(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}


const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const ZONES: Readonly<Record<string, number>> = {
  ut: 0,
  utc: 0,
  gmt: 0,
  z: 0,
  est: -300,
  edt: -240,
  cst: -360,
  cdt: -300,
  mst: -420,
  mdt: -360,
  pst: -480,
  pdt: -420,
};

function isoTime(text: string): number | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?)?\s*(Z|[+-]\d{2}:?\d{2})?$/i.exec(text);
  if (match === null) {
    return undefined;
  }
  const milliseconds = match[7] === undefined ? 0 : Math.trunc(Number('0.' + match[7]) * 1000);
  return timeOf(
    {
      year: Number(match[1]),
      month: Number(match[2]),
      day: Number(match[3]),
      hour: Number(match[4] ?? 0),
      minute: Number(match[5] ?? 0),
      second: Number(match[6] ?? 0),
      milliseconds,
    },
    offsetOf(match[8]),
  );
}

function rfc822Time(text: string): number | undefined {
  const match = /^(?:[A-Za-z]{3,9},?\s+)?(\d{1,2})\s+([A-Za-z]{3,9})\.?\s+(\d{2}|\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([A-Za-z]{1,5}|[+-]\d{4})?$/.exec(
    text,
  );
  if (match === null) {
    return undefined;
  }
  const month = MONTHS.indexOf((match[2] ?? '').slice(0, 3).toLowerCase());
  if (month < 0) {
    return undefined;
  }
  const written = Number(match[3]);
  const year = (match[3] ?? '').length === 2 ? (written < 50 ? 2000 + written : 1900 + written) : written;
  const parts = {
    year,
    month: month + 1,
    day: Number(match[1]),
    hour: Number(match[4]),
    minute: Number(match[5]),
    second: Number(match[6] ?? 0),
    milliseconds: 0,
  };
  return timeOf(parts, offsetOf(match[7]));
}

interface DateParts {
  readonly year: number;
  readonly month: number;
  readonly day: number;
  readonly hour: number;
  readonly minute: number;
  readonly second: number;
  readonly milliseconds: number;
}

function timeOf(parts: DateParts, offset: number | undefined): number | undefined {
  if (offset === undefined) {
    return undefined;
  }
  const local = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second, parts.milliseconds);
  const check = new Date(local);
  if (check.getUTCFullYear() !== parts.year || check.getUTCMonth() !== parts.month - 1 || check.getUTCDate() !== parts.day) {
    return undefined;
  }
  if (parts.hour > 23 || parts.minute > 59 || parts.second > 60) {
    return undefined;
  }
  const time = local - offset * 60_000;
  return Number.isFinite(time) && Math.abs(time) <= 8.64e15 ? time : undefined;
}

function offsetOf(zone: string | undefined): number | undefined {
  if (zone === undefined) {
    return 0;
  }
  const numeric = /^([+-])(\d{2}):?(\d{2})$/.exec(zone);
  if (numeric !== null) {
    const minutes = Number(numeric[2]) * 60 + Number(numeric[3]);
    return numeric[1] === '-' ? -minutes : minutes;
  }
  return ZONES[zone.toLowerCase()];
}
