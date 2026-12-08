import * as path from 'node:path';
import ts from 'typescript';
import { assert } from '../../../shared/core/assert';
import { SEO_LIMITS } from '../../../shared/properties/seo/seoLimits';
import { rulePath } from '../../../shared/properties/seo/sitemap/sitemapRules';
import type { ConfigTree } from '../astroConfig/configAst';
import { lineIndent, styleOf } from '../astroConfig/configEdit';
import { projectText, walkProject } from './seoFiles';

export interface HideList {
  readonly file: string;
  readonly name: string;
  readonly helperFile: string;
  readonly entries: readonly string[];
  readonly readers: readonly string[];
}

const MODULE_EXTENSIONS = ['', '.ts', '.mts', '.js', '.mjs'] as const;
const READER_FILE = /\.(astro|ts|tsx|js|jsx|mjs|mts|md|mdx)$/i;
const READERS_MAX = 6;
const READER_FILES_SCANNED_MAX = 2_000;

function parsed(file: string, text: string): ts.SourceFile {
  return ts.createSourceFile(file, text, ts.ScriptTarget.ES2022, true, file.endsWith('.js') || file.endsWith('.mjs') ? ts.ScriptKind.JS : ts.ScriptKind.TS);
}

function resolved(root: string, from: string, specifier: string): { readonly file: string; readonly text: string } | undefined {
  if (!specifier.startsWith('./') && !specifier.startsWith('../')) {
    return undefined;
  }
  const joined = path.posix.normalize(path.posix.join(path.posix.dirname(from), specifier));
  if (joined.startsWith('..') || joined.startsWith('/')) {
    return undefined;
  }
  for (const extension of MODULE_EXTENSIONS) {
    const file = `${joined}${extension}`;
    const text = projectText(root, file);
    if (text !== undefined) {
      return { file, text };
    }
  }
  return undefined;
}

function namedImport(source: ts.SourceFile, local: string): { readonly module: string; readonly exported: string } | undefined {
  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier) || statement.importClause?.isTypeOnly === true) {
      continue;
    }
    const bindings = statement.importClause?.namedBindings;
    if (bindings === undefined || !ts.isNamedImports(bindings)) {
      continue;
    }
    const found = bindings.elements.find((element) => element.name.text === local);
    if (found !== undefined) {
      return { module: statement.moduleSpecifier.text, exported: found.propertyName?.text ?? local };
    }
  }
  return undefined;
}

function unwrapped(expression: ts.Expression): ts.Expression {
  let current = expression;
  for (let depth = 0; depth < 4 && ts.isParenthesizedExpression(current); depth += 1) {
    current = current.expression;
  }
  return current;
}

function returned(body: ts.ConciseBody | undefined): ts.Expression | undefined {
  if (body === undefined) {
    return undefined;
  }
  if (!ts.isBlock(body)) {
    return unwrapped(body);
  }
  const [only] = body.statements;
  return body.statements.length === 1 && only !== undefined && ts.isReturnStatement(only) && only.expression !== undefined
    ? unwrapped(only.expression)
    : undefined;
}

function singleParameter(parameters: ts.NodeArray<ts.ParameterDeclaration>): string | undefined {
  const [only] = parameters;
  return parameters.length === 1 && only !== undefined && ts.isIdentifier(only.name) && only.initializer === undefined && only.dotDotDotToken === undefined
    ? only.name.text
    : undefined;
}

function filterHelper(filter: ts.Expression): string | undefined {
  const value = unwrapped(filter);
  if (!ts.isArrowFunction(value) && !ts.isFunctionExpression(value)) {
    return undefined;
  }
  const parameter = singleParameter(value.parameters);
  const body = returned(value.body);
  if (parameter === undefined || body === undefined || !ts.isPrefixUnaryExpression(body) || body.operator !== ts.SyntaxKind.ExclamationToken) {
    return undefined;
  }
  const call = unwrapped(body.operand);
  if (!ts.isCallExpression(call) || !ts.isIdentifier(call.expression) || call.arguments.length !== 1) {
    return undefined;
  }
  const [argument] = call.arguments;
  if (argument === undefined || !ts.isPropertyAccessExpression(argument) || argument.name.text !== 'pathname') {
    return undefined;
  }
  const made = unwrapped(argument.expression);
  if (!ts.isNewExpression(made) || !ts.isIdentifier(made.expression) || made.expression.text !== 'URL' || made.arguments?.length !== 1) {
    return undefined;
  }
  const [page] = made.arguments;
  return page !== undefined && ts.isIdentifier(page) && page.text === parameter ? call.expression.text : undefined;
}

function isExported(statement: ts.Statement): boolean {
  return ts.canHaveModifiers(statement) && (ts.getModifiers(statement) ?? []).some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword);
}

function constValue(source: ts.SourceFile, name: string): { readonly value: ts.Expression; readonly exported: boolean } | undefined {
  for (const statement of source.statements) {
    if (!ts.isVariableStatement(statement) || (statement.declarationList.flags & ts.NodeFlags.Const) === 0) {
      continue;
    }
    for (const declaration of statement.declarationList.declarations) {
      if (ts.isIdentifier(declaration.name) && declaration.name.text === name && declaration.initializer !== undefined) {
        return { value: unwrapped(declaration.initializer), exported: isExported(statement) };
      }
    }
  }
  return undefined;
}

function helperShape(source: ts.SourceFile, name: string): { readonly set: string; readonly normalize: string } | undefined {
  let parameters: ts.NodeArray<ts.ParameterDeclaration> | undefined;
  let body: ts.ConciseBody | undefined;
  for (const statement of source.statements) {
    if (ts.isFunctionDeclaration(statement) && statement.name?.text === name && isExported(statement)) {
      parameters = statement.parameters;
      body = statement.body;
    }
  }
  const declared = parameters === undefined ? constValue(source, name) : undefined;
  if (declared !== undefined && declared.exported && (ts.isArrowFunction(declared.value) || ts.isFunctionExpression(declared.value))) {
    parameters = declared.value.parameters;
    body = declared.value.body;
  }
  const parameter = parameters === undefined ? undefined : singleParameter(parameters);
  const result = returned(body);
  if (parameter === undefined || result === undefined || !ts.isCallExpression(result) || result.arguments.length !== 1) {
    return undefined;
  }
  const has = result.expression;
  if (!ts.isPropertyAccessExpression(has) || has.name.text !== 'has' || !ts.isIdentifier(has.expression)) {
    return undefined;
  }
  const [inner] = result.arguments;
  if (inner === undefined || !ts.isCallExpression(inner) || !ts.isIdentifier(inner.expression) || inner.arguments.length !== 1) {
    return undefined;
  }
  const [given] = inner.arguments;
  return given !== undefined && ts.isIdentifier(given) && given.text === parameter ? { set: has.expression.text, normalize: inner.expression.text } : undefined;
}

function setSource(source: ts.SourceFile, set: string, normalize: string): string | undefined {
  const declared = constValue(source, set);
  const made = declared?.value;
  if (made === undefined || !ts.isNewExpression(made) || !ts.isIdentifier(made.expression) || made.expression.text !== 'Set' || made.arguments?.length !== 1) {
    return undefined;
  }
  const [mapped] = made.arguments;
  if (mapped === undefined || !ts.isCallExpression(mapped) || mapped.arguments.length !== 1) {
    return undefined;
  }
  const map = mapped.expression;
  const [mapper] = mapped.arguments;
  if (!ts.isPropertyAccessExpression(map) || map.name.text !== 'map' || !ts.isIdentifier(map.expression)) {
    return undefined;
  }
  return mapper !== undefined && ts.isIdentifier(mapper) && mapper.text === normalize ? map.expression.text : undefined;
}

export function listLiteral(
  source: ts.SourceFile,
  name: string,
): { readonly array: ts.ArrayLiteralExpression; readonly entries: readonly string[] } | undefined {
  const declared = constValue(source, name);
  if (declared === undefined || !declared.exported) {
    return undefined;
  }
  let value = declared.value;
  for (let depth = 0; depth < 3 && (ts.isAsExpression(value) || ts.isSatisfiesExpression(value)); depth += 1) {
    value = unwrapped(value.expression);
  }
  if (!ts.isArrayLiteralExpression(value) || value.elements.length > SEO_LIMITS.rulesMax) {
    return undefined;
  }
  const entries: string[] = [];
  for (const element of value.elements) {
    if (!ts.isStringLiteral(element) && !ts.isNoSubstitutionTemplateLiteral(element)) {
      return undefined;
    }
    entries.push(element.text);
  }
  return { array: value, entries };
}

function readersOf(root: string, folder: string, names: readonly string[], skip: ReadonlySet<string>): readonly string[] {
  const pattern = new RegExp(`\\b(?:${names.join('|')})\\b`);
  const found: string[] = [];
  const files = walkProject(root, folder).files.filter((file) => READER_FILE.test(file) && !skip.has(file));
  for (const file of files.slice(0, READER_FILES_SCANNED_MAX)) {
    if (found.length >= READERS_MAX) {
      break;
    }
    const text = projectText(root, file);
    if (text !== undefined && pattern.test(text)) {
      found.push(file);
    }
  }
  return found;
}

export function findHideList(input: {
  readonly root: string;
  readonly configFile: string;
  readonly tree: ConfigTree;
  readonly filter: ts.Expression;
  readonly sourceDirectory: string;
}): HideList | undefined {
  const helper = filterHelper(input.filter);
  const imported = helper === undefined ? undefined : namedImport(input.tree.source, helper);
  const helperModule = imported === undefined ? undefined : resolved(input.root, input.configFile, imported.module);
  if (imported === undefined || helperModule === undefined) {
    return undefined;
  }
  const helperSource = parsed(helperModule.file, helperModule.text);
  const shape = helperShape(helperSource, imported.exported);
  const listName = shape === undefined ? undefined : setSource(helperSource, shape.set, shape.normalize);
  if (listName === undefined) {
    return undefined;
  }
  let listFile = { file: helperModule.file, source: helperSource, name: listName };
  const listImport = namedImport(helperSource, listName);
  if (listImport !== undefined) {
    const module = resolved(input.root, helperModule.file, listImport.module);
    if (module === undefined) {
      return undefined;
    }
    listFile = { file: module.file, source: parsed(module.file, module.text), name: listImport.exported };
  }
  const literal = listLiteral(listFile.source, listFile.name);
  if (literal === undefined) {
    return undefined;
  }
  const skip = new Set([input.configFile, helperModule.file, listFile.file]);
  const readers = readersOf(input.root, input.sourceDirectory, [imported.exported, listFile.name], skip);
  assert(listFile.name.length > 0, 'A recognised list has a name');
  return { file: listFile.file, name: listFile.name, helperFile: helperModule.file, entries: literal.entries, readers };
}

export function entryFor(entries: readonly string[], pathname: string): string {
  const bare = rulePath(pathname);
  const folders = entries.filter((entry) => entry !== '/');
  const slashed = folders.length > 0 && folders.every((entry) => entry.endsWith('/'));
  return slashed && bare !== '/' ? `${bare}/` : bare;
}

function fileQuote(text: string): '"' | "'" {
  const doubles = text.split('"').length;
  const singles = text.split("'").length;
  return doubles >= singles ? '"' : "'";
}

function hasComment(text: string): boolean {
  return /\/\/|\/\*/.test(text);
}

export function editHideList(
  text: string,
  file: string,
  change: { readonly name: string; readonly add: readonly string[]; readonly remove: readonly string[] },
): string | undefined {
  const found = listLiteral(parsed(file, text), change.name);
  if (found === undefined) {
    return undefined;
  }
  const { array } = found;
  const source = array.getSourceFile();
  const elements = [...array.elements];
  const gone = new Set(change.remove);
  const kept = found.entries.filter((entry) => !gone.has(entry));
  const appended = change.add.filter((entry, index, all) => !kept.includes(entry) && all.indexOf(entry) === index);
  const expected = [...kept, ...appended];
  assert(expected.length <= SEO_LIMITS.rulesMax, 'A list stays within its bound');
  const style = styleOf(text);
  const first = elements[0];
  const quote = first === undefined ? fileQuote(text) : first.getText(source).startsWith("'") ? "'" : '"';
  const written = (entry: string): string => (quote === '"' ? JSON.stringify(entry) : `'${entry.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`);
  const staying = elements.filter((element) => !(ts.isStringLiteralLike(element) && gone.has(element.text)));
  const lastStaying = staying.at(-1);
  const edits: { readonly start: number; readonly end: number; readonly text: string }[] = [];
  const inside = { start: array.getStart(source) + 1, end: array.end - 1 };
  if (lastStaying === undefined) {
    if (hasComment(text.slice(inside.start, inside.end))) {
      return undefined;
    }
    edits.push({ ...inside, text: appended.map(written).join(', ') });
  } else {
    const lastIndex = elements.indexOf(lastStaying);
    for (const [index, element] of elements.entries()) {
      if (staying.includes(element)) {
        continue;
      }
      const next = elements[index + 1];
      const span =
        index < lastIndex && next !== undefined
          ? { start: element.getStart(source), end: next.getStart(source) }
          : { start: elements[index - 1]?.end ?? element.getStart(source), end: element.end };
      if (hasComment(text.slice(span.start, span.end))) {
        return undefined;
      }
      edits.push({ ...span, text: '' });
    }
    if (appended.length > 0) {
      const multiline = text.slice(inside.start, inside.end).includes('\n');
      const separator = multiline ? `,${style.eol}${lineIndent(text, lastStaying.getStart(source))}` : ', ';
      const at = elements.at(-1)?.end ?? lastStaying.end;
      edits.push({ start: at, end: at, text: appended.map((entry) => `${separator}${written(entry)}`).join('') });
    }
  }
  if (edits.length === 0) {
    return text;
  }
  const next = [...edits].sort((one, two) => two.start - one.start).reduce((out, edit) => out.slice(0, edit.start) + edit.text + out.slice(edit.end), text);
  const after = listLiteral(parsed(file, next), change.name);
  return after !== undefined && JSON.stringify(after.entries) === JSON.stringify(expected) ? next : undefined;
}
