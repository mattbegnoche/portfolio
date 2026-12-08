import ts from 'typescript';
import { PLATFORM_LIMITS } from '../../../shared/core/limits';

export const ASTRO_CONFIG_LIMITS = {
  charsMax: PLATFORM_LIMITS.stringUnitsMax,
  depthMax: 8,
  nodesMax: PLATFORM_LIMITS.arrayLengthMax,
} as const satisfies Record<string, number>;

export interface ConfigImport {
  readonly local: string;
  readonly module: string;
}

export interface ConfigTree {
  readonly source: ts.SourceFile;
  readonly options: ts.ObjectLiteralExpression | undefined;
  readonly imports: readonly ConfigImport[];
  readonly changed: ReadonlySet<string> | 'all';
}

export function syntaxErrorsIn(text: string, fileName: string): boolean {
  const compiled = ts.transpileModule(text, {
    reportDiagnostics: true,
    compilerOptions: { target: ts.ScriptTarget.Latest, module: ts.ModuleKind.ESNext, allowJs: true },
    fileName,
  });
  return (compiled.diagnostics ?? []).length > 0;
}

function sourceFileOf(text: string): ts.SourceFile {
  return ts.createSourceFile('astro.config.ts', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
}

function importsOf(source: ts.SourceFile): readonly ConfigImport[] {
  const found: ConfigImport[] = [];
  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) {
      continue;
    }
    const module = statement.moduleSpecifier.text;
    const clause = statement.importClause;
    if (clause?.name !== undefined) {
      found.push({ local: clause.name.text, module });
    }
    const bindings = clause?.namedBindings;
    if (bindings !== undefined && ts.isNamedImports(bindings)) {
      for (const element of bindings.elements) {
        found.push({ local: element.name.text, module });
      }
    } else if (bindings !== undefined) {
      found.push({ local: bindings.name.text, module });
    }
  }
  return found;
}

function declaredValue(source: ts.SourceFile, name: string): ts.Expression | undefined {
  for (const statement of source.statements) {
    if (ts.isVariableStatement(statement)) {
      const declaration = statement.declarationList.declarations.find((each) => ts.isIdentifier(each.name) && each.name.text === name);
      if (declaration !== undefined) {
        return declaration.initializer;
      }
    }
  }
  return undefined;
}

function objectOf(source: ts.SourceFile, expression: ts.Expression | undefined, names: Set<string>, depth: number): ts.ObjectLiteralExpression | undefined {
  if (expression === undefined || depth >= ASTRO_CONFIG_LIMITS.depthMax) {
    return undefined;
  }
  if (ts.isObjectLiteralExpression(expression)) {
    return expression;
  }
  if (ts.isSatisfiesExpression(expression) || ts.isAsExpression(expression) || ts.isParenthesizedExpression(expression)) {
    return objectOf(source, expression.expression, names, depth + 1);
  }
  if (ts.isCallExpression(expression) && ts.isIdentifier(expression.expression) && expression.expression.text === 'defineConfig') {
    return objectOf(source, expression.arguments[0], names, depth + 1);
  }
  if (!ts.isIdentifier(expression)) {
    return undefined;
  }
  names.add(expression.text);
  return objectOf(source, declaredValue(source, expression.text), names, depth + 1);
}

function exportedExpression(source: ts.SourceFile): ts.Expression | undefined {
  for (const statement of source.statements) {
    if (ts.isExportAssignment(statement)) {
      return statement.expression;
    }
    if (ts.isExpressionStatement(statement) && ts.isBinaryExpression(statement.expression) && statement.expression.left.getText(source) === 'module.exports') {
      return statement.expression.right;
    }
  }
  return undefined;
}

function memberChain(reference: ts.Node): { readonly top: ts.Node; readonly key: string | undefined } {
  let top = reference;
  let key: string | undefined;
  for (let step = 0; step < ASTRO_CONFIG_LIMITS.nodesMax; step += 1) {
    const parent = top.parent;
    const member = (ts.isPropertyAccessExpression(parent) || ts.isElementAccessExpression(parent)) && parent.expression === top;
    if (!member && !(ts.isNonNullExpression(parent) || ts.isParenthesizedExpression(parent) || ts.isAsExpression(parent))) {
      break;
    }
    if (member && key === undefined) {
      if (ts.isPropertyAccessExpression(parent)) {
        key = parent.name.text;
      } else if (ts.isElementAccessExpression(parent) && ts.isStringLiteralLike(parent.argumentExpression)) {
        key = parent.argumentExpression.text;
      } else {
        key = '*';
      }
    }
    top = parent;
  }
  return { top, key };
}

function mayChange(top: ts.Node): boolean {
  const parent = top.parent;
  if (ts.isBinaryExpression(parent)) {
    const assigns = parent.operatorToken.kind >= ts.SyntaxKind.FirstAssignment && parent.operatorToken.kind <= ts.SyntaxKind.LastAssignment;
    return assigns;
  }
  if (ts.isPrefixUnaryExpression(parent) || ts.isPostfixUnaryExpression(parent)) {
    return parent.operator === ts.SyntaxKind.PlusPlusToken || parent.operator === ts.SyntaxKind.MinusMinusToken;
  }
  return ts.isDeleteExpression(parent) || ts.isCallExpression(parent) || ts.isNewExpression(parent) || ts.isVariableDeclaration(parent);
}

function harmlessUse(node: ts.Identifier, names: ReadonlySet<string>): boolean {
  let top: ts.Node = node;
  for (let depth = 0; depth < ASTRO_CONFIG_LIMITS.depthMax; depth += 1) {
    const wrapper = top.parent;
    if (!(ts.isAsExpression(wrapper) || ts.isSatisfiesExpression(wrapper) || ts.isParenthesizedExpression(wrapper))) {
      break;
    }
    top = wrapper;
  }
  const parent = top.parent;
  if (ts.isVariableDeclaration(parent)) {
    return parent.name === top || (ts.isIdentifier(parent.name) && names.has(parent.name.text));
  }
  if (ts.isCallExpression(parent)) {
    return ts.isIdentifier(parent.expression) && parent.expression.text === 'defineConfig';
  }
  if (ts.isBinaryExpression(parent)) {
    return parent.right === top && parent.left.getText() === 'module.exports';
  }
  if ((ts.isPropertyAccessExpression(parent) || ts.isPropertyAssignment(parent)) && parent.name === top) {
    return true;
  }
  return (
    ts.isExportAssignment(parent) || ts.isSpreadAssignment(parent) || ts.isSpreadElement(parent) || ts.isTypeQueryNode(parent) || ts.isTypeOfExpression(parent)
  );
}

function changedKeys(source: ts.SourceFile, names: ReadonlySet<string>): ReadonlySet<string> | 'all' {
  const changed = new Set<string>();
  if (names.size === 0) {
    return changed;
  }
  const pending: ts.Node[] = [source];
  for (let visited = 0; pending.length > 0; visited += 1) {
    const node = pending.pop();
    if (node === undefined || visited > ASTRO_CONFIG_LIMITS.nodesMax) {
      return 'all';
    }
    if (ts.isIdentifier(node) && names.has(node.text)) {
      const chain = memberChain(node);
      if (chain.key === undefined) {
        if (!harmlessUse(node, names)) {
          return 'all';
        }
      } else if (mayChange(chain.top)) {
        if (chain.key === '*') {
          return 'all';
        }
        changed.add(chain.key);
      }
    }
    node.forEachChild((child) => {
      pending.push(child);
    });
  }
  return changed;
}

export function readConfigTree(text: string): ConfigTree | undefined {
  if (text.length > ASTRO_CONFIG_LIMITS.charsMax || syntaxErrorsIn(text, 'astro.config.ts')) {
    return undefined;
  }
  const source = sourceFileOf(text);
  const names = new Set<string>();
  const options = objectOf(source, exportedExpression(source), names, 0);
  return { source, options, imports: importsOf(source), changed: changedKeys(source, names) };
}

export function propertyName(property: ts.ObjectLiteralElementLike): string | undefined {
  const name = property.name;
  return name !== undefined && (ts.isIdentifier(name) || ts.isStringLiteral(name)) ? name.text : undefined;
}

function maySetAnyKey(property: ts.ObjectLiteralElementLike): boolean {
  return ts.isSpreadAssignment(property) || (property.name !== undefined && ts.isComputedPropertyName(property.name));
}

export function hasSpread(object: ts.ObjectLiteralExpression): boolean {
  return object.properties.some(maySetAnyKey);
}

export function writtenProperty(object: ts.ObjectLiteralExpression, key: string): ts.ObjectLiteralElementLike | undefined {
  return [...object.properties].reverse().find((property) => propertyName(property) === key);
}

export type EffectiveProperty =
  | { readonly kind: 'unset' }
  | { readonly kind: 'code' }
  | { readonly kind: 'property'; readonly property: ts.ObjectLiteralElementLike };

export function effectiveProperty(tree: ConfigTree, object: ts.ObjectLiteralExpression, key: string): EffectiveProperty {
  if (object === tree.options && (tree.changed === 'all' || tree.changed.has(key))) {
    return { kind: 'code' };
  }
  const property = writtenProperty(object, key);
  const after = property === undefined ? object.properties : object.properties.slice(object.properties.indexOf(property) + 1);
  if (after.some(maySetAnyKey)) {
    return { kind: 'code' };
  }
  return property === undefined ? { kind: 'unset' } : { kind: 'property', property };
}

export type Literal = string | number | boolean | readonly Literal[] | { readonly [key: string]: Literal };

export function literalOf(expression: ts.Expression, depth = 0): { readonly value: Literal } | undefined {
  if (depth >= ASTRO_CONFIG_LIMITS.depthMax) {
    return undefined;
  }
  if (ts.isStringLiteralLike(expression)) {
    return { value: expression.text };
  }
  if (ts.isNumericLiteral(expression)) {
    return { value: Number(expression.text) };
  }
  if (expression.kind === ts.SyntaxKind.TrueKeyword || expression.kind === ts.SyntaxKind.FalseKeyword) {
    return { value: expression.kind === ts.SyntaxKind.TrueKeyword };
  }
  if (ts.isArrayLiteralExpression(expression)) {
    const items = expression.elements.map((element) => literalOf(element, depth + 1));
    return items.every((item) => item !== undefined) ? { value: items.map((item) => item.value) } : undefined;
  }
  if (ts.isObjectLiteralExpression(expression)) {
    const entries: [string, Literal][] = [];
    for (const property of expression.properties) {
      const name = propertyName(property);
      const value = ts.isPropertyAssignment(property) ? literalOf(property.initializer, depth + 1) : undefined;
      if (name === undefined || value === undefined) {
        return undefined;
      }
      entries.push([name, value.value]);
    }
    return { value: Object.fromEntries(entries) };
  }
  if (ts.isAsExpression(expression) || ts.isSatisfiesExpression(expression)) {
    return literalOf(expression.expression, depth + 1);
  }
  return undefined;
}

export type Setting = { readonly kind: 'unset' } | { readonly kind: 'code' } | { readonly kind: 'value'; readonly value: Literal };

export function settingOf(tree: ConfigTree | undefined, object: ts.ObjectLiteralExpression | undefined, key: string): Setting {
  if (tree === undefined || object === undefined) {
    return { kind: 'code' };
  }
  const found = effectiveProperty(tree, object, key);
  if (found.kind !== 'property') {
    return { kind: found.kind };
  }
  const value = ts.isPropertyAssignment(found.property) ? literalOf(found.property.initializer) : undefined;
  return value === undefined ? { kind: 'code' } : { kind: 'value', value: value.value };
}

export function stringSetting(tree: ConfigTree | undefined, key: string): string | undefined {
  const setting = settingOf(tree, tree?.options, key);
  return setting.kind === 'value' && typeof setting.value === 'string' ? setting.value : undefined;
}

export interface IntegrationCall {
  readonly module: string;
  readonly call: ts.CallExpression;
  readonly direct: boolean;
}

export function integrationCalls(tree: ConfigTree): readonly IntegrationCall[] {
  const property = tree.options === undefined ? undefined : writtenProperty(tree.options, 'integrations');
  if (tree.options === undefined || property === undefined || !ts.isPropertyAssignment(property)) {
    return [];
  }
  const modules = new Map(tree.imports.map((each) => [each.local, each.module]));
  const array = property.initializer;
  const effective = effectiveProperty(tree, tree.options, 'integrations').kind === 'property';
  const found: IntegrationCall[] = [];
  const pending: ts.Node[] = [array];
  for (let index = 0; index < pending.length && index < 20_000; index += 1) {
    const node = pending[index];
    if (node === undefined) {
      break;
    }
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      const module = modules.get(node.expression.text);
      if (module !== undefined) {
        found.push({ module, call: node, direct: effective && node.parent === array });
        continue;
      }
    }
    node.forEachChild((child) => {
      pending.push(child);
    });
  }
  return found;
}

export function identifierUses(tree: ConfigTree, binding: string): number {
  let uses = 0;
  const pending: ts.Node[] = [tree.source];
  for (let index = 0; index < pending.length && index < ASTRO_CONFIG_LIMITS.nodesMax; index += 1) {
    const node = pending[index];
    if (node === undefined) {
      break;
    }
    if (ts.isIdentifier(node) && node.text === binding) {
      uses += 1;
    }
    node.forEachChild((child) => {
      pending.push(child);
    });
  }
  return uses;
}
