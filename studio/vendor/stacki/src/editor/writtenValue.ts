
import { assert } from '../../shared/core/assert';
import { PLATFORM_LIMITS } from '../../shared/core/limits';
import { codeMarker, imageMarker, marker } from './dataSample';
import type { ImportLike } from './dataSource';
import { parseExpression, type Js } from './loopSyntax';

const unquote = (value: unknown): unknown => (typeof value === 'string' && /^".*"$/.test(value) ? value.slice(1, -1) : value);

export const WRITTEN_VALUE_LIMITS = {
  depthMax: 6,
  entriesMax: 200,
  sourceCharsMax: PLATFORM_LIMITS.stringUnitsMax,
} as const satisfies Record<string, number>;

const IMAGE_FILE = /\.(?:png|jpe?g|gif|webp|avif|svg)(?:\?.*)?$/i;

export function imageImports(imports: readonly ImportLike[]): ReadonlyMap<string, string> {
  const out = new Map<string, string>();
  for (const imp of imports) {
    const name = imp.name ?? '';
    const spec = imp.path ?? '';
    if (imp.named !== true) {
      if (name !== '' && IMAGE_FILE.test(spec)) {
        out.set(name, spec);
      }
    }
  }
  assert(out.size <= imports.length, 'imageImports: one image per import at most');
  return out;
}

export interface WrittenScope {
  readonly known: ReadonlyMap<string, unknown>;
  readonly images: ReadonlyMap<string, string>;
}

export function writtenValue(source: string, scope: WrittenScope): unknown {
  if (source.length > WRITTEN_VALUE_LIMITS.sourceCharsMax) {
    return codeMarker(source);
  }
  const parsed = parseExpression(source);
  if (parsed === undefined) {
    return codeMarker(source);
  }
  assert(parsed.source.includes(source), 'writtenValue: the parsed text is the source');
  return valueOfJs(parsed.expression, parsed.source, scope, 0);
}

function valueOfJs(js: Js, source: string, scope: WrittenScope, depth: number): unknown {
  const text = source.slice(js.from, js.to);
  if (depth >= WRITTEN_VALUE_LIMITS.depthMax) {
    return codeMarker(text);
  }
  switch (js.kind) {
    case 'string':
    case 'number':
    case 'boolean':
      return js.value;
    case 'null':
      return undefined;
    case 'array':
      return js.items.slice(0, WRITTEN_VALUE_LIMITS.entriesMax).map((item) => valueOfJs(item, source, scope, depth + 1));
    case 'object': {
      const out: Record<string, unknown> = {};
      for (const entry of js.entries.slice(0, WRITTEN_VALUE_LIMITS.entriesMax)) {
        if (entry.key !== undefined) {
          out[entry.key] = valueOfJs(entry.value, source, scope, depth + 1);
        }
      }
      return out;
    }
    case 'name':
    case 'member':
      return valueOfPath(text, scope);
    case 'binary':
      return valueOfBinary(js.operator, valueOfJs(js.left, source, scope, depth + 1), valueOfJs(js.right, source, scope, depth + 1), text);
    case 'conditional': {
      const test = valueOfJs(js.test, source, scope, depth + 1);
      if (isCode(test)) {
        return codeMarker(text);
      }
      return valueOfJs(test ? js.consequent : js.alternate, source, scope, depth + 1);
    }
    case 'function':
    case 'other':
    case 'new':
    case 'index':
    case 'call':
    case 'await':
    case 'unary':
      return codeMarker(text);
    default: {
      const exhaustive: never = js;
      return exhaustive;
    }
  }
}

function isCode(value: unknown): boolean {
  return marker(value) === 'code';
}

function valueOfBinary(operator: string, left: unknown, right: unknown, text: string): unknown {
  if (isCode(left)) {
    return codeMarker(text);
  }
  switch (operator) {
    case '??':
      return left === null || left === undefined ? right : left;
    case '||':
      return left ? left : right;
    case '&&':
      return left ? right : left;
    default:
      break;
  }
  if (isCode(right)) {
    return codeMarker(text);
  }
  switch (operator) {
    case '===':
    case '==':
      return left === right;
    case '!==':
    case '!=':
      return left !== right;
    default:
      return codeMarker(text);
  }
}

function valueOfPath(text: string, scope: WrittenScope): unknown {
  const path = text.replace(/\?\./g, '.');
  const image = scope.images.get(path);
  if (image !== undefined) {
    return imageMarker(image);
  }
  if (scope.known.has(path)) {
    const value = unquote(scope.known.get(path));
    return isCode(value) ? codeMarker(text) : value;
  }
  const member = memberOf(path, scope.known);
  return member === undefined ? codeMarker(text) : member;
}

function memberOf(path: string, known: ReadonlyMap<string, unknown>): unknown {
  const [root, ...steps] = path.split('.');
  if (root === undefined || !known.has(root) || steps.length === 0) {
    return undefined;
  }
  let value: unknown = known.get(root);
  for (const step of steps.slice(0, MEMBER_STEPS_MAX)) {
    if (typeof value !== 'object' || value === null || isCode(value)) {
      return undefined;
    }
    if (!Object.prototype.hasOwnProperty.call(value, step)) {
      return undefined;
    }
    value = Reflect.get(value, step);
  }
  return steps.length <= MEMBER_STEPS_MAX ? value : undefined;
}

const MEMBER_STEPS_MAX = 8;

export function derivedProp(declaration: string, props: ReadonlyMap<string, string>): string | undefined {
  if (declaration.length > WRITTEN_VALUE_LIMITS.sourceCharsMax) {
    return undefined;
  }
  const parsed = parseExpression(declaration);
  if (parsed === undefined) {
    return undefined;
  }
  let js: Js = parsed.expression;
  for (let step = 0; step < WRITTEN_VALUE_LIMITS.depthMax; step++) {
    if (js.kind === 'name') {
      return props.get(js.name);
    }
    if (js.kind === 'member') {
      js = js.object;
    } else if (js.kind === 'binary' && FALLBACK_OPERATORS.has(js.operator)) {
      js = js.left;
    } else {
      return undefined;
    }
  }
  return undefined;
}

const FALLBACK_OPERATORS: ReadonlySet<string> = new Set(['??', '||']);
