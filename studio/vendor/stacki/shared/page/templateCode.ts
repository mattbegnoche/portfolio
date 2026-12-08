
import { parser } from '@lezer/javascript';
import type { SyntaxNode } from '@lezer/common';
import { assert } from '../core/assert';
import { TEMPLATE_CODE_LIMITS, type TemplateCode, type TemplateCodeHost, type TemplateCodeKind, type TemplateCodeName } from './templateCodeTypes';
import { readLoopTailStep } from './loopTail';

export {
  TEMPLATE_CODE_LIMITS,
  type TemplateCode,
  type TemplateCodeHost,
  type TemplateCodeKind,
  type TemplateCodeName,
  type TemplateCodeShape,
} from './templateCodeTypes';

const templateParser = parser.configure({ dialect: 'ts jsx' });

export function readTemplateCode(source: string, host: TemplateCodeHost): TemplateCode | undefined {
  if (source.length > TEMPLATE_CODE_LIMITS.sourceCharsMax) {
    return undefined;
  }
  if (!/=>\s*\{|\bfunction\b/.test(source)) {
    return undefined;
  }
  const key = `${host}\u0000${source}`;
  if (cache.has(key)) {
    return cache.get(key);
  }
  const read = readUncached(source, host);
  remember(key, read);
  assert(cache.size <= TEMPLATE_CODE_LIMITS.cacheEntriesMax, 'readTemplateCode: the cache is bounded');
  return read;
}

const cache = new Map<string, TemplateCode | undefined>();

export function readFunctionNames(source: string): readonly TemplateCodeName[] {
  if (source.length > TEMPLATE_CODE_LIMITS.sourceCharsMax) {
    return [];
  }
  if (!/=>|\bfunction\b/.test(source)) {
    return [];
  }
  const key = `names\u0000${source}`;
  const known = namesCache.get(key);
  if (known !== undefined) {
    return known;
  }
  const read = readFunctionNamesUncached(source);
  if (namesCache.size >= TEMPLATE_CODE_LIMITS.cacheEntriesMax) {
    const oldest = namesCache.keys().next();
    if (oldest.done !== true) {
      namesCache.delete(oldest.value);
    }
  }
  namesCache.set(key, read);
  assert(namesCache.size <= TEMPLATE_CODE_LIMITS.cacheEntriesMax, 'readFunctionNames: the cache is bounded');
  return read;
}

const namesCache = new Map<string, readonly TemplateCodeName[]>();

function readFunctionNamesUncached(source: string): readonly TemplateCodeName[] {
  const text = source.startsWith('{') && source.endsWith('}') ? `(${source.slice(1, -1)})` : source;
  assert(text.length === source.length, 'readFunctionNames: offsets are those of the source');
  const tree = templateParser.parse(text);
  const names: TemplateCodeName[] = [];
  const cursor = tree.topNode.cursor();
  for (let visited = 0; visited < TEMPLATE_CODE_LIMITS.nodesVisitedMax; visited++) {
    const isFunction = cursor.name === 'ArrowFunction' || cursor.name === 'FunctionExpression';
    if (isFunction && calledWhereWritten(cursor.node, text)) {
      const read = functionScopeNames(cursor.node, text);
      if (read === undefined) {
        return [];
      }
      names.push(...read);
    }
    if (!cursor.next(!isFunction)) {
      break;
    }
  }
  const unique = names.filter((entry, index) => names.findIndex((other) => other.name === entry.name) === index);
  assert(unique.length <= names.length, 'readFunctionNames: duplicates are dropped, never added');
  return unique.slice(0, TEMPLATE_CODE_LIMITS.namesMax);
}

function calledWhereWritten(written: SyntaxNode, text: string): boolean {
  let outer: SyntaxNode = written;
  for (let depth = 0; depth < TEMPLATE_CODE_LIMITS.statementsMax && outer.parent?.name === 'ParenthesizedExpression'; depth++) {
    outer = outer.parent;
  }
  const parent = outer.parent ?? undefined;
  if (parent === undefined) {
    return false;
  }
  if (parent.name === 'CallExpression') {
    return parent.firstChild?.from === outer.from;
  }
  const call = parent.name === 'ArgList' ? (parent.parent ?? undefined) : undefined;
  if (call === undefined || call.name !== 'CallExpression' || firstArgument(call)?.from !== outer.from) {
    return false;
  }
  const callee = call.firstChild ?? undefined;
  const method = callee?.name === 'MemberExpression' ? (callee.lastChild ?? undefined) : undefined;
  return method?.name === 'PropertyName' && text.slice(method.from, method.to) === 'then';
}

function functionScopeNames(written: SyntaxNode, text: string): readonly TemplateCodeName[] | undefined {
  if (recoveredFrom(written, text)) {
    return undefined;
  }
  const names: TemplateCodeName[] = [];
  let parameter = written.getChild('ParamList')?.firstChild ?? undefined;
  for (let index = 0; parameter !== undefined && index < TEMPLATE_CODE_LIMITS.statementsMax; index++) {
    if (parameter.name === 'VariableDefinition') {
      names.push(simpleName(parameter, text));
    } else if (parameter.name === 'ObjectPattern' || parameter.name === 'ArrayPattern') {
      names.push(...patternNames(parameter, text));
    }
    parameter = parameter.nextSibling ?? undefined;
  }
  const body = blockBodyOf(written);
  const statements = body === undefined ? [] : statementsOf(body);
  if (statements === undefined) {
    return undefined;
  }
  names.push(...declaredNames(statements, text));
  return names;
}

function remember(key: string, read: TemplateCode | undefined): void {
  if (cache.size >= TEMPLATE_CODE_LIMITS.cacheEntriesMax) {
    const oldest = cache.keys().next();
    if (oldest.done !== true) {
      cache.delete(oldest.value);
    }
  }
  cache.set(key, read);
}

function readUncached(source: string, host: TemplateCodeHost): TemplateCode | undefined {
  const text = source.startsWith('{') && source.endsWith('}') ? `(${source.slice(1, -1)})` : source;
  assert(text.length === source.length, 'readTemplateCode: offsets are those of the source');
  const tree = templateParser.parse(text);
  const body = host === 'expression' ? firstFunctionBody(tree.topNode) : loopCallbackBody(tree.topNode, text);
  if (body === undefined) {
    return undefined;
  }
  assert(body.name === 'Block', 'readTemplateCode: a function body with statements is a block');
  return bodyCode(body, text, host);
}

function loopCallbackBody(top: SyntaxNode, text: string): SyntaxNode | undefined {
  const cursor = top.cursor();
  for (let visited = 0; visited < TEMPLATE_CODE_LIMITS.nodesVisitedMax; visited++) {
    if (cursor.name === 'CallExpression') {
      const call = cursor.node;
      const method = call.firstChild?.lastChild;
      if (call.firstChild?.name === 'MemberExpression' && method?.name === 'PropertyName') {
        const word = text.slice(method.from, method.to);
        if (word === 'map' || word === 'flatMap') {
          const object = call.firstChild.firstChild;
          if (object !== null && readLoopTailStep(text.slice(object.to, call.to))?.code.length === call.to - object.to) {
            if (!cursor.next()) {
              return undefined;
            }
            continue;
          }
          const callback = firstArgument(call);
          return callback === undefined ? undefined : blockBodyOf(callback);
        }
      }
    }
    if (!cursor.next()) {
      return undefined;
    }
  }
  return undefined;
}

function firstFunctionBody(top: SyntaxNode): SyntaxNode | undefined {
  const cursor = top.cursor();
  for (let visited = 0; visited < TEMPLATE_CODE_LIMITS.nodesVisitedMax; visited++) {
    if (cursor.name === 'ArrowFunction' || cursor.name === 'FunctionExpression') {
      const body = blockBodyOf(cursor.node);
      if (body !== undefined) {
        return body;
      }
    }
    if (!cursor.next()) {
      return undefined;
    }
  }
  return undefined;
}

function firstArgument(call: SyntaxNode): SyntaxNode | undefined {
  const list = call.getChild('ArgList');
  let child = list?.firstChild ?? undefined;
  for (let index = 0; child !== undefined && index < TEMPLATE_CODE_LIMITS.statementsMax; index++) {
    if (child.name !== '(' && child.name !== ',' && child.name !== ')') {
      return child;
    }
    child = child.nextSibling ?? undefined;
  }
  return undefined;
}

function blockBodyOf(node: SyntaxNode): SyntaxNode | undefined {
  if (node.name !== 'ArrowFunction' && node.name !== 'FunctionExpression') {
    return undefined;
  }
  const body = node.lastChild;
  return body?.name === 'Block' ? body : undefined;
}

function bodyCode(body: SyntaxNode, text: string, host: TemplateCodeHost): TemplateCode | undefined {
  const statements = statementsOf(body);
  if (statements === undefined) {
    return undefined;
  }
  const markupAt = statements.findIndex((statement) => holdsMarkup(statement));
  if (markupAt <= 0) {
    return undefined;
  }
  const guard = host === 'guarded-loop' ? guardAt(statements, markupAt) : undefined;
  const codeEnd = guard ?? markupAt;
  if (codeEnd <= 0) {
    return undefined;
  }
  const leading = statements.slice(0, codeEnd);
  const first = leading[0];
  const last = leading[leading.length - 1];
  assert(first !== undefined, 'bodyCode: the code has a first statement');
  assert(last !== undefined, 'bodyCode: the code has a last statement');
  const marked = statements[markupAt];
  const around = guard === undefined && (markupAt !== statements.length - 1 || marked?.name !== 'ReturnStatement');
  return {
    code: text.slice(first.from, last.to),
    from: first.from,
    to: last.to,
    names: leading.some((statement) => recoveredFrom(statement, text)) ? [] : declaredNames(leading, text),
    shape: around ? 'around' : 'before',
  };
}

function guardAt(statements: readonly SyntaxNode[], markupAt: number): number | undefined {
  const at = statements.length - 2;
  if (markupAt < at) {
    return undefined;
  }
  if (statements[at]?.name !== 'IfStatement') {
    return undefined;
  }
  return statements[at + 1]?.name === 'ReturnStatement' ? at : undefined;
}

function statementsOf(body: SyntaxNode): readonly SyntaxNode[] | undefined {
  const statements: SyntaxNode[] = [];
  let child = body.firstChild;
  for (let index = 0; child !== null; index++) {
    if (index > TEMPLATE_CODE_LIMITS.statementsMax) {
      return undefined;
    }
    if (!PUNCTUATION_OR_COMMENT.has(child.name)) {
      statements.push(child);
    }
    child = child.nextSibling;
  }
  return statements;
}

function recoveredFrom(statement: SyntaxNode, text: string): boolean {
  const cursor = statement.cursor();
  const end = statement.to;
  for (let visited = 0; visited < TEMPLATE_CODE_LIMITS.nodesVisitedMax; visited++) {
    if (visited > 0 && cursor.from >= end) {
      return false;
    }
    if (cursor.type.isError) {
      const definite = text.slice(cursor.from, cursor.to) === '!' && cursor.node.prevSibling?.name === 'VariableDefinition';
      if (!definite) {
        return true;
      }
    }
    if (!cursor.next()) {
      return false;
    }
  }
  return true;
}

const PUNCTUATION_OR_COMMENT: ReadonlySet<string> = new Set(['{', '}', 'LineComment', 'BlockComment']);

function holdsMarkup(statement: SyntaxNode): boolean {
  const cursor = statement.cursor();
  const end = statement.to;
  for (let visited = 0; visited < TEMPLATE_CODE_LIMITS.nodesVisitedMax; visited++) {
    if (cursor.from >= end && visited > 0) {
      return false;
    }
    if (cursor.name.startsWith('JSX')) {
      return true;
    }
    if (!cursor.next()) {
      return false;
    }
  }
  return true;
}

function declaredNames(statements: readonly SyntaxNode[], text: string): readonly TemplateCodeName[] {
  const names: TemplateCodeName[] = [];
  for (const statement of statements) {
    if (statement.name !== 'VariableDeclaration') {
      continue;
    }
    let child = statement.firstChild;
    for (let index = 0; child !== null && index < TEMPLATE_CODE_LIMITS.statementsMax; index++) {
      if (child.name === 'VariableDefinition') {
        names.push(simpleName(child, text));
      } else if (child.name === 'ObjectPattern' || child.name === 'ArrayPattern') {
        names.push(...patternNames(child, text));
      }
      child = child.nextSibling;
    }
  }
  const unique = names.filter((entry, index) => names.findIndex((other) => other.name === entry.name) === index);
  assert(unique.length <= names.length, 'declaredNames: duplicates are dropped, never added');
  return unique.slice(0, TEMPLATE_CODE_LIMITS.namesMax);
}

function simpleName(definition: SyntaxNode, text: string): TemplateCodeName {
  const name = text.slice(definition.from, definition.to);
  assert(name.length > 0, 'simpleName: a declared name has text');
  const definite = definition.nextSibling ?? undefined;
  const next =
    definite !== undefined && definite.type.isError && text.slice(definite.from, definite.to) === '!' ? (definite.nextSibling ?? undefined) : definite;
  const annotation = next?.name === 'TypeAnnotation' ? next : undefined;
  const equals = (annotation ?? next ?? definition).name === 'Equals' ? (annotation ?? next) : (annotation?.nextSibling ?? undefined);
  const initializer = equals?.name === 'Equals' ? (equals.nextSibling ?? undefined) : undefined;
  const type = annotation === undefined ? (initializer === undefined ? undefined : assertedType(initializer, text)) : annotationText(annotation, text);
  const kind = type === undefined ? undefined : annotatedKind(type);
  const inferred = kind ?? (initializer === undefined ? 'value' : initializerKind(initializer, text));
  const value = initializer !== undefined && LITERALS.has(initializer.name) ? text.slice(initializer.from, initializer.to) : undefined;
  const shown = value === undefined || value.length > TEMPLATE_CODE_LIMITS.valueCharsMax ? {} : { value };
  return { name, kind: inferred, ...typed(type), ...shown };
}

function annotationText(annotation: SyntaxNode, text: string): string | undefined {
  const written = text.slice(annotation.from, annotation.to).replace(/^:\s*/, '').trim();
  return written === '' || written.length > TEMPLATE_CODE_LIMITS.valueCharsMax ? undefined : written.replace(/\s+/g, ' ');
}

function assertedType(initializer: SyntaxNode, text: string): string | undefined {
  if (initializer.name !== 'BinaryExpression') {
    return undefined;
  }
  let child = initializer.firstChild ?? undefined;
  for (let index = 0; child !== undefined && index < TEMPLATE_CODE_LIMITS.statementsMax; index++) {
    if (child.name === 'as' || child.name === 'satisfies') {
      const written = text.slice(child.to, initializer.to).trim();
      return written === '' || written.length > TEMPLATE_CODE_LIMITS.valueCharsMax ? undefined : written.replace(/\s+/g, ' ');
    }
    child = child.nextSibling ?? undefined;
  }
  return undefined;
}

function typed(type: string | undefined): { readonly type?: string } {
  return type === undefined ? {} : { type };
}

const LITERALS: ReadonlySet<string> = new Set(['String', 'Number', 'BooleanLiteral', 'ArrayExpression', 'ObjectExpression']);

function patternNames(pattern: SyntaxNode, text: string): readonly TemplateCodeName[] {
  const names: TemplateCodeName[] = [];
  const annotation = pattern.nextSibling?.name === 'TypeAnnotation' ? annotationText(pattern.nextSibling, text) : undefined;
  const keyType = (key: string): { readonly type?: string } =>
    annotation === undefined || pattern.name !== 'ObjectPattern' ? {} : typed(`${annotation}[${JSON.stringify(key)}]`);
  const cursor = pattern.cursor();
  const end = pattern.to;
  for (let visited = 0; visited < TEMPLATE_CODE_LIMITS.nodesVisitedMax && cursor.next(); visited++) {
    if (cursor.from >= end) {
      break;
    }
    if (cursor.name === 'VariableDefinition') {
      const key = cursor.node.parent?.name === 'PatternProperty' ? (cursor.node.parent.getChild('PropertyName') ?? undefined) : undefined;
      names.push({ name: text.slice(cursor.from, cursor.to), kind: 'value', ...(key === undefined ? {} : keyType(text.slice(key.from, key.to))) });
    } else if (cursor.name === 'PatternProperty' && cursor.node.getChild('VariableDefinition') === null) {
      const key = cursor.node.getChild('PropertyName');
      if (key !== null) {
        const keyName = text.slice(key.from, key.to);
        names.push({ name: keyName, kind: 'value', ...keyType(keyName) });
      }
    }
  }
  return names;
}

function annotatedKind(type: string): TemplateCodeKind | undefined {
  if (/\[\]$|^(readonly\s+)?(Readonly)?Array</.test(type)) {
    return 'list';
  }
  return ANNOTATED_KINDS.get(type);
}

const ANNOTATED_KINDS: ReadonlyMap<string, TemplateCodeKind> = new Map<string, TemplateCodeKind>([
  ['string', 'text'],
  ['number', 'number'],
  ['boolean', 'boolean'],
]);

function initializerKind(initializer: SyntaxNode, text: string): TemplateCodeKind {
  switch (initializer.name) {
    case 'String':
    case 'TemplateString':
      return 'text';
    case 'Number':
      return 'number';
    case 'BooleanLiteral':
      return 'boolean';
    case 'ArrayExpression':
      return 'list';
    case 'ObjectExpression':
      return 'object';
    case 'MemberExpression':
      return memberName(initializer, text) === 'length' ? 'number' : 'value';
    case 'CallExpression': {
      const callee = initializer.firstChild;
      const method = callee?.name === 'MemberExpression' ? memberName(callee, text) : undefined;
      return method === undefined ? 'value' : (METHOD_KINDS.get(method) ?? 'value');
    }
    default:
      return 'value';
  }
}

function memberName(member: SyntaxNode, text: string): string | undefined {
  const property = member.lastChild;
  return property?.name === 'PropertyName' ? text.slice(property.from, property.to) : undefined;
}

const METHOD_KINDS: ReadonlyMap<string, TemplateCodeKind> = new Map<string, TemplateCodeKind>([
  ['toUpperCase', 'text'],
  ['toLowerCase', 'text'],
  ['trim', 'text'],
  ['trimStart', 'text'],
  ['trimEnd', 'text'],
  ['padStart', 'text'],
  ['padEnd', 'text'],
  ['replace', 'text'],
  ['replaceAll', 'text'],
  ['join', 'text'],
  ['toFixed', 'text'],
  ['toLocaleDateString', 'text'],
  ['toLocaleString', 'text'],
  ['toISOString', 'text'],
  ['toString', 'text'],
  ['map', 'list'],
  ['filter', 'list'],
  ['flatMap', 'list'],
  ['split', 'list'],
  ['sort', 'list'],
  ['toSorted', 'list'],
  ['reverse', 'list'],
  ['entries', 'list'],
  ['keys', 'list'],
  ['values', 'list'],
  ['indexOf', 'number'],
  ['findIndex', 'number'],
  ['includes', 'boolean'],
  ['some', 'boolean'],
  ['every', 'boolean'],
  ['startsWith', 'boolean'],
  ['endsWith', 'boolean'],
]);
