
export const CANVAS_ASSET_LIMITS = {
  sheetsMax: 256,
  addressCharsMax: 2048,
  definitionsMax: 64,
  definitionCharsMax: 64 * 1024,
  scriptsMax: 64,
  variablesMax: 256,
  variableNameCharsMax: 128,
  variableValueCharsMax: 1024,
} as const satisfies Record<string, number>;

export interface CanvasSheet {
  readonly href: string;
  readonly source?: string;
}

export const CANVAS_INHERITED_PROPERTIES = [
  'color',
  'font-family',
  'font-feature-settings',
  'font-size',
  'font-style',
  'font-variation-settings',
  'font-weight',
  'letter-spacing',
  'line-height',
  'text-transform',
  'word-spacing',
] as const;

export const CANVAS_DEFINITION_TAGS = ['clippath', 'filter', 'lineargradient', 'marker', 'mask', 'pattern', 'radialgradient', 'symbol'] as const;

export function canvasAddress(value: string): boolean {
  if (value.length === 0 || value.length > CANVAS_ASSET_LIMITS.addressCharsMax) {
    return false;
  }
  if (/[\s"'<>\\`{}]/.test(value)) {
    return false;
  }
  if (value.startsWith('/')) {
    return !value.startsWith('//');
  }
  return /^https?:\/\/[^/]/.test(value);
}

export function canvasModuleId(value: string): boolean {
  if (value.length === 0 || value.length > CANVAS_ASSET_LIMITS.addressCharsMax) {
    return false;
  }
  if (!/^(\/|[A-Za-z]:\/)[^\t\n\r"'<>\\`{}]*$/.test(value)) {
    return false;
  }
  const path = value.split('?', 1)[0] ?? '';
  return !path.split('/').includes('..');
}

export function canvasScriptAddress(value: string): boolean {
  if (!canvasAddress(value) || !value.startsWith('/')) {
    return false;
  }
  if (value.startsWith('/@vite/') || value.startsWith('/@id/') || value.startsWith('/__avb') || value.includes('/node_modules/')) {
    return false;
  }
  const path = value.split('?', 1)[0] ?? '';
  if (path.split('/').includes('..')) {
    return false;
  }
  return value.startsWith('/src/') || value.startsWith('/@fs/');
}

export function canvasDefinitionSafe(markup: string): boolean {
  if (/<\s*\/?\s*(script|foreignobject|iframe|object|embed|style)\b/i.test(markup)) {
    return false;
  }
  if (/\son[a-z]+\s*=/i.test(markup)) {
    return false;
  }
  return !/javascript:|<!\[CDATA\[|<\/svg/i.test(markup);
}

export function canvasVariableName(name: string): boolean {
  if (name.length > CANVAS_ASSET_LIMITS.variableNameCharsMax) {
    return false;
  }
  if (/^--[A-Za-z0-9_-]+$/.test(name)) {
    return true;
  }
  return CANVAS_INHERITED_PROPERTIES.some((property) => property === name);
}

export function canvasVariableValue(value: string): boolean {
  if (value.length === 0 || value.length > CANVAS_ASSET_LIMITS.variableValueCharsMax) {
    return false;
  }
  return !/[;{}<>\\]|!important/i.test(value);
}

export function parseCanvasSheets(input: unknown): readonly CanvasSheet[] | undefined {
  if (!Array.isArray(input) || input.length > CANVAS_ASSET_LIMITS.sheetsMax) {
    return undefined;
  }
  const items: readonly unknown[] = input;
  const sheets: CanvasSheet[] = [];
  for (const item of items) {
    if (typeof item !== 'object' || item === null || !('href' in item)) {
      return undefined;
    }
    const href: unknown = item.href;
    if (typeof href !== 'string' || !canvasAddress(href)) {
      return undefined;
    }
    const source: unknown = 'source' in item ? item.source : undefined;
    if (source === undefined) {
      sheets.push({ href });
    } else if (typeof source === 'string' && canvasModuleId(source)) {
      sheets.push({ href, source });
    } else {
      return undefined;
    }
  }
  return sheets;
}

export function parseCanvasDefinitions(input: unknown): readonly string[] | undefined {
  if (!Array.isArray(input) || input.length > CANVAS_ASSET_LIMITS.definitionsMax) {
    return undefined;
  }
  const definitions: string[] = [];
  let chars = 0;
  for (const item of input) {
    if (typeof item !== 'string' || !canvasDefinitionSafe(item)) {
      return undefined;
    }
    chars += item.length;
    if (chars > CANVAS_ASSET_LIMITS.definitionCharsMax) {
      return undefined;
    }
    definitions.push(item);
  }
  return definitions;
}

export function parseCanvasScripts(input: unknown): readonly string[] | undefined {
  if (!Array.isArray(input) || input.length > CANVAS_ASSET_LIMITS.scriptsMax) {
    return undefined;
  }
  const scripts: string[] = [];
  for (const item of input) {
    if (typeof item !== 'string' || !canvasScriptAddress(item)) {
      return undefined;
    }
    scripts.push(item);
  }
  return scripts;
}

export function parseCanvasVariables(input: unknown): Readonly<Record<string, string>> | undefined {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return undefined;
  }
  const entries = Object.entries(input);
  if (entries.length > CANVAS_ASSET_LIMITS.variablesMax) {
    return undefined;
  }
  const variables: Record<string, string> = {};
  for (const [name, value] of entries) {
    if (typeof value !== 'string' || !canvasVariableName(name) || !canvasVariableValue(value)) {
      return undefined;
    }
    variables[name] = value;
  }
  return variables;
}
