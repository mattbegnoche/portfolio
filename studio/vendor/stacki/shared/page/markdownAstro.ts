import { assert } from '../core/assert';
import { plainStringBody } from '../core/codeLiteral';
import { PLATFORM_LIMITS } from '../core/limits';

export const MARKDOWN_ASTRO_LIMITS = {
  imageTagCharsMax: PLATFORM_LIMITS.stringUnitsMax,
  imagePropsMax: PLATFORM_LIMITS.arrayLengthMax,
  noteLabelCharsMax: 200,
  captionCharsMax: PLATFORM_LIMITS.stringUnitsMax,
} as const;

export const NOTE_CLASS = 'stacki-note';
export const NOTE_REF_CLASS = 'stacki-note-ref';
export const NOTE_ATTRIBUTE = 'data-stacki-note';
export const ASTRO_IMAGE_ATTRIBUTE = 'data-stacki-astro';

export const NOTE_DEFINITION = /^ {0,3}\[\^([^\]\s]{1,200})\]:(?:[ \t]+(.*))?$/;
export const NOTE_REFERENCE = /^\[\^([^\]\s]{1,200})\]/;

export interface AstroImageProp {
  readonly name: string;
  readonly value: string;
}

export interface AstroImageTag {
  readonly address: string;
  readonly importName: string | undefined;
  readonly alt: string;
  readonly props: readonly AstroImageProp[];
}


export function noteEnd(lines: readonly string[], index: number): number {
  assert(NOTE_DEFINITION.test(lines[index] ?? ''), 'noteEnd: a note opens on its label');
  let end = index + 1;
  while (end < lines.length && !blank(lines[end] ?? '')) {
    end += 1;
  }
  for (let guard = 0; guard < lines.length; guard += 1) {
    let next = end;
    while (next < lines.length && blank(lines[next] ?? '')) {
      next += 1;
    }
    if (next === end || next >= lines.length || !/^(?: {4}|\t)/.test(lines[next] ?? '')) {
      break;
    }
    end = next + 1;
    while (end < lines.length && !blank(lines[end] ?? '')) {
      end += 1;
    }
  }
  assert(end > index, 'noteEnd: a note has its own line');
  return end;
}


const LITERAL = /^(?:https?:\/\/|www\.)[^\s<]+/i;
const EMAIL_LITERAL = /^[A-Za-z0-9._+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/;

export function literalLink(text: string): { readonly text: string; readonly href: string } | undefined {
  const web = LITERAL.exec(text);
  if (web !== null) {
    const link = trimmedLiteral(web[0]);
    const host = link.replace(/^https?:\/\//i, '').replace(/^www\./i, '');
    if (!/^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*/.test(host) || link.length < 5) {
      return undefined;
    }
    if (/^www\./i.test(link) && !host.includes('.')) {
      return undefined;
    }
    return { text: link, href: /^www\./i.test(link) ? `http://${link}` : link };
  }
  const email = EMAIL_LITERAL.exec(text);
  if (email !== null && !/[-_]$/.test(email[0])) {
    const address = email[0].replace(/\.$/, '');
    return { text: address, href: `mailto:${address}` };
  }
  return undefined;
}

function trimmedLiteral(link: string): string {
  let end = link.length;
  for (let guard = 0; guard < link.length; guard += 1) {
    const last = link[end - 1] ?? '';
    if ('?!.,:*_~\'"'.includes(last)) {
      end -= 1;
      continue;
    }
    if (last === ')') {
      const kept = link.slice(0, end);
      const opens = (kept.match(/\(/g) ?? []).length;
      const closes = (kept.match(/\)/g) ?? []).length;
      if (closes > opens) {
        end -= 1;
        continue;
      }
    }
    break;
  }
  return link.slice(0, end);
}


const DEFAULT_IMPORT = /^import[ \t]+([A-Za-z_$][\w$]*)[ \t]+from[ \t]+(?:'((?:[^'\\\n]|\\.)+)'|"((?:[^"\\\n]|\\.)+)")[ \t]*;?[ \t]*$/;
const IMAGE_IMPORT = /^import[ \t]*\{[^}]*\bImage\b[^}]*\}[ \t]*from[ \t]*['"]astro:assets['"]/m;

export function defaultImports(lines: readonly string[]): ReadonlyMap<string, string> {
  const imports = new Map<string, string>();
  for (const line of lines) {
    const match = DEFAULT_IMPORT.exec(line.trim());
    if (match !== null) {
      const path = plainStringBody(match[2] ?? match[3] ?? '');
      if (path !== undefined) {
        imports.set(match[1] ?? '', path);
      }
    }
  }
  return imports;
}

export function importsImage(markdown: string): boolean {
  return IMAGE_IMPORT.test(markdown);
}

export function parseAstroImageTag(source: string, imports: ReadonlyMap<string, string>): AstroImageTag | undefined {
  const text = source.trim();
  if (text.length > MARKDOWN_ASTRO_LIMITS.imageTagCharsMax || !text.startsWith('<Image') || !text.endsWith('/>')) {
    return undefined;
  }
  const attributes = jsxAttributes(text.slice('<Image'.length, -2));
  if (attributes === undefined) {
    return undefined;
  }
  let address: string | undefined;
  let importName: string | undefined;
  let alt = '';
  const props: AstroImageProp[] = [];
  for (const attribute of attributes) {
    if (attribute.name === 'src') {
      const name = /^\{\s*([A-Za-z_$][\w$]*)\s*\}$/.exec(attribute.value)?.[1];
      importName = name;
      address = name === undefined ? stringValue(attribute.value) : imports.get(name);
    } else if (attribute.name === 'alt') {
      const written = stringValue(attribute.value);
      if (written === undefined) {
        return undefined;
      }
      alt = written;
    } else {
      props.push(attribute);
    }
  }
  if (address === undefined || address === '') {
    return undefined;
  }
  return { address, importName, alt, props };
}

const ATTRIBUTE_VALUE = /^(?:"[^"]*"|'[^']*'|\{\s*(?:-?\d+(?:\.\d+)?|true|false|[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*|"[^"]*"|'[^']*')\s*\})/;
const WHOLE_VALUE = new RegExp(`${ATTRIBUTE_VALUE.source}$`);

function jsxAttributes(text: string): readonly AstroImageProp[] | undefined {
  const attributes: AstroImageProp[] = [];
  let index = 0;
  for (let guard = 0; guard <= text.length; guard += 1) {
    while (index < text.length && /\s/.test(text[index] ?? '')) {
      index += 1;
    }
    if (index >= text.length) {
      return attributes;
    }
    const name = /^[A-Za-z_][\w-]*/.exec(text.slice(index))?.[0];
    if (name === undefined) {
      return undefined;
    }
    index += name.length;
    if (text[index] !== '=') {
      attributes.push({ name, value: '' });
      continue;
    }
    index += 1;
    const value = ATTRIBUTE_VALUE.exec(text.slice(index))?.[0];
    if (value === undefined) {
      return undefined;
    }
    index += value.length;
    attributes.push({ name, value });
  }
  return undefined;
}

function stringValue(value: string): string | undefined {
  const quoted = /^(?:"([^"]*)"|'([^']*)')$/.exec(value);
  if (quoted === null) {
    return undefined;
  }
  return decodeAttribute(quoted[1] ?? quoted[2] ?? '');
}

function decodeAttribute(text: string): string {
  return text
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

export function astroImageData(importName: string | undefined, props: readonly AstroImageProp[]): string {
  assert(props.length <= MARKDOWN_ASTRO_LIMITS.imagePropsMax, 'astroImageData: a bounded number of settings');
  assert(
    props.every((prop) => prop.name !== 'src' && prop.name !== 'alt'),
    'astroImageData: src and alt are the image itself',
  );
  return JSON.stringify({ name: importName ?? '', props: props.map((prop) => [prop.name, prop.value]) });
}

export function parseAstroImageData(text: string): { readonly importName: string | undefined; readonly props: readonly AstroImageProp[] } | undefined {
  let input: unknown;
  try {
    input = JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
  if (typeof input !== 'object' || input === null || !('name' in input) || !('props' in input)) {
    return undefined;
  }
  const { name, props } = input;
  if (typeof name !== 'string' || !Array.isArray(props) || props.length > MARKDOWN_ASTRO_LIMITS.imagePropsMax) {
    return undefined;
  }
  const read: AstroImageProp[] = [];
  for (const entry of props as readonly unknown[]) {
    if (!Array.isArray(entry) || entry.length !== 2) {
      return undefined;
    }
    const [propName, value] = entry as readonly unknown[];
    if (typeof propName !== 'string' || typeof value !== 'string' || !/^[A-Za-z_][\w-]*$/.test(propName)) {
      return undefined;
    }
    if (propName === 'src' || propName === 'alt' || !(value === '' || WHOLE_VALUE.test(value))) {
      return undefined;
    }
    read.push({ name: propName, value });
  }
  return { importName: /^[A-Za-z_$][\w$]*$/.test(name) ? name : undefined, props: read };
}

export function astroImageTag(image: { readonly name: string } | { readonly address: string }, alt: string, props: readonly AstroImageProp[]): string {
  const source = 'name' in image ? `{${image.name}}` : `"${encodeAttribute(image.address)}"`;
  const rest = props.map((prop) => (prop.value === '' ? ` ${prop.name}` : ` ${prop.name}=${prop.value}`)).join('');
  const tag = `<Image src=${source} alt="${encodeAttribute(alt)}"${rest} />`;
  assert(tag.startsWith('<Image '), 'astroImageTag: one Image tag');
  assert(tag.endsWith(' />'), 'astroImageTag: closing itself');
  return tag;
}

function encodeAttribute(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
}

export function importNameFor(path: string, taken: ReadonlySet<string>): string {
  const file = path.split('/').pop() ?? 'image';
  const words = file
    .replace(/\.[^.]*$/, '')
    .split(/[^A-Za-z0-9]+/)
    .filter((word) => word !== '');
  const camel = words.map((word, at) => (at === 0 ? word.charAt(0).toLowerCase() + word.slice(1) : word.charAt(0).toUpperCase() + word.slice(1))).join('');
  const base = `${/^[A-Za-z_$]/.test(camel) ? camel : `image${camel}`}Image`;
  let name = base;
  for (let suffix = 2; taken.has(name) && suffix < taken.size + 3; suffix += 1) {
    name = `${base}${suffix}`;
  }
  assert(!taken.has(name), 'importNameFor: a name no import has');
  assert(/^[A-Za-z_$][\w$]*$/.test(name), 'importNameFor: a JavaScript name');
  return name;
}

export function importedAddress(address: string): boolean {
  return !/^(?:[a-z][a-z0-9+.-]*:|\/)/i.test(address);
}


export function figureParts(lines: readonly string[]): { readonly image: readonly string[]; readonly caption: string } | undefined {
  const trimmed = lines.map((line) => line.trim());
  if (trimmed[0] !== '<figure>' || trimmed[trimmed.length - 1] !== '</figure>') {
    return undefined;
  }
  let last = trimmed.length - 1;
  let caption = '';
  let at = last - 1;
  while (at > 0 && trimmed[at] === '') {
    at -= 1;
  }
  const captionLine = /^<figcaption>([^<{}]*)<\/figcaption>$/.exec(trimmed[at] ?? '');
  if (captionLine !== null) {
    caption = captionLine[1] ?? '';
    last = at;
  }
  const inner = trimmed.slice(1, last);
  const first = inner.findIndex((line) => line !== '');
  const end = inner.length - [...inner].reverse().findIndex((line) => line !== '');
  if (first < 1 || end > inner.length - 1 || inner.slice(first, end).some((line) => line === '')) {
    return undefined;
  }
  if (caption.length > MARKDOWN_ASTRO_LIMITS.captionCharsMax) {
    return undefined;
  }
  return { image: lines.slice(1 + first, 1 + end), caption };
}

export function figureMarkdown(image: string, caption: string): string {
  assert(image.trim() !== '', 'figureMarkdown: a figure holds an image');
  assert(!caption.includes('\n'), 'figureMarkdown: a caption is one line');
  const captionLine = caption === '' ? '' : `<figcaption>${caption}</figcaption>\n`;
  return `<figure>\n\n${image}\n\n${captionLine}</figure>`;
}

function blank(line: string): boolean {
  return /^[ \t]*$/.test(line);
}
