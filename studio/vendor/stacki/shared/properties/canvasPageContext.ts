import { assert } from '../core/assert';
import { parseCanvasDefinitions, parseCanvasScripts, parseCanvasSheets, parseCanvasVariables, type CanvasSheet } from './canvasPageAssets';

export const CANVAS_CONTEXT_MESSAGE = {
  ask: 'avb:canvas-context',
  reply: 'avb:canvas-context-reply',
} as const;

export const CANVAS_CONTEXT_LIMITS = {
  attributesMax: 32,
  attributeNameCharsMax: 64,
  attributeValueCharsMax: 2048,
  stylesMax: 32,
  styleCharsMax: 96 * 1024,
  componentCharsMax: 1024,
  answerMsMax: 400,
} as const satisfies Record<string, number>;

export interface CanvasPageContext {
  readonly html: Readonly<Record<string, string>>;
  readonly body: Readonly<Record<string, string>>;
  readonly inlineStyles: readonly string[];
  readonly sheets: readonly CanvasSheet[];
  readonly definitions: readonly string[];
  readonly scripts: readonly string[];
  readonly variables: Readonly<Record<string, string>>;
}

export const EMPTY_CANVAS_CONTEXT: CanvasPageContext = { html: {}, body: {}, inlineStyles: [], sheets: [], definitions: [], scripts: [], variables: {} };

export function canvasContextAttribute(name: string): boolean {
  if (name.length === 0 || name.length > CANVAS_CONTEXT_LIMITS.attributeNameCharsMax) {
    return false;
  }
  if (!/^[a-z][a-z0-9-]*$/.test(name)) {
    return false;
  }
  if (name.startsWith('on')) {
    return false;
  }
  if (name.startsWith('data-avb') || name.startsWith('data-stacki') || name.startsWith('data-astro')) {
    return false;
  }
  return name === 'class' || name === 'style' || name === 'lang' || name === 'dir' || name.startsWith('data-');
}

export function canvasContextClasses(value: string): string {
  return value
    .split(/\s+/)
    .filter((name) => name.length > 0 && name !== 'stacki-designer')
    .join(' ');
}

export function parseCanvasPageContext(input: unknown): CanvasPageContext | undefined {
  if (typeof input !== 'object' || input === null) {
    return undefined;
  }
  const html = 'html' in input ? attributesOf(input.html) : undefined;
  const body = 'body' in input ? attributesOf(input.body) : undefined;
  const inlineStyles = 'inlineStyles' in input ? stylesOf(input.inlineStyles) : undefined;
  if (html === undefined || body === undefined || inlineStyles === undefined) {
    return undefined;
  }
  const sheets = 'sheets' in input ? parseCanvasSheets(input.sheets) : undefined;
  const definitions = 'definitions' in input ? parseCanvasDefinitions(input.definitions) : undefined;
  const scripts = 'scripts' in input ? parseCanvasScripts(input.scripts) : undefined;
  const variables = 'variables' in input ? parseCanvasVariables(input.variables) : undefined;
  if (sheets === undefined || definitions === undefined || scripts === undefined || variables === undefined) {
    return undefined;
  }
  return { html, body, inlineStyles, sheets, definitions, scripts, variables };
}

export function canvasContextSelection(input: unknown): string | undefined {
  if (typeof input !== 'string' || input.length === 0 || input.length > CANVAS_CONTEXT_LIMITS.componentCharsMax) {
    return undefined;
  }
  return /^([\w\-./@ ]+\.astro\|)?\d+(\.\d+)*$/.test(input) ? input : undefined;
}

export function canvasContextComponent(input: unknown): string | undefined {
  if (typeof input !== 'string' || input.length === 0 || input.length > CANVAS_CONTEXT_LIMITS.componentCharsMax) {
    return undefined;
  }
  return /^[\w\-./@ ]+\.astro$/.test(input) && !input.split('/').includes('..') ? input : undefined;
}

export function parseCanvasContextReply(input: unknown, id: number): CanvasPageContext | undefined {
  assert(Number.isSafeInteger(id), 'A context question has a whole-number id');
  if (typeof input !== 'object' || input === null || !('type' in input) || input.type !== CANVAS_CONTEXT_MESSAGE.reply) {
    return undefined;
  }
  if (!('id' in input) || input.id !== id || !('context' in input)) {
    return undefined;
  }
  return parseCanvasPageContext(input.context);
}

function attributesOf(input: unknown): Readonly<Record<string, string>> | undefined {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return undefined;
  }
  const entries = Object.entries(input);
  if (entries.length > CANVAS_CONTEXT_LIMITS.attributesMax) {
    return undefined;
  }
  const attributes: Record<string, string> = {};
  for (const [name, value] of entries) {
    if (typeof value !== 'string' || value.length > CANVAS_CONTEXT_LIMITS.attributeValueCharsMax) {
      return undefined;
    }
    if (canvasContextAttribute(name)) {
      attributes[name] = name === 'class' ? canvasContextClasses(value) : value;
    }
  }
  return attributes;
}

function stylesOf(input: unknown): readonly string[] | undefined {
  if (!Array.isArray(input) || input.length > CANVAS_CONTEXT_LIMITS.stylesMax) {
    return undefined;
  }
  const styles: string[] = [];
  let chars = 0;
  for (const item of input) {
    if (typeof item !== 'string') {
      return undefined;
    }
    chars += item.length;
    if (chars > CANVAS_CONTEXT_LIMITS.styleCharsMax) {
      return undefined;
    }
    if (item.trim().length > 0) {
      styles.push(item);
    }
  }
  return styles;
}
