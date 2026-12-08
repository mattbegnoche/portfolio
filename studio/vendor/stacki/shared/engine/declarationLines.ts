import { parser } from '@lezer/javascript';
import type { SyntaxNode } from '@lezer/common';
import { assert } from '../core/assert';

export interface DeclarationLines {
  readonly line: number;
  readonly lineLast: number;
}

export type ImportedName = { readonly kind: 'default' } | { readonly kind: 'named'; readonly name: string };

const tsParser = parser.configure({ dialect: 'ts' });
const tsxParser = parser.configure({ dialect: 'ts jsx' });

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;

export function declarationLines(module: { readonly text: unknown; readonly path: unknown }, wanted: ImportedName): DeclarationLines | undefined {
  const { text, path } = module;
  if (typeof text !== 'string' || typeof path !== 'string') {
    return undefined;
  }
  if (wanted.kind === 'named' && !validName(wanted.name)) {
    return undefined;
  }
  if (text.length === 0) {
    return undefined;
  }
  const jsx = /\.[jt]sx$/i.test(path);
  const top = (jsx ? tsxParser : tsParser).parse(text).topNode;
  const statement = exportedStatement(readModule(top, { text, wanted }), wanted);
  if (statement === undefined) {
    return undefined;
  }
  const from = leadingCommentStart(statement, text);
  const lines = lineSpan(text, from, statement.to);
  assert(lines.lineLast <= lineCount(text), 'declarationLines: a declaration ends inside the text');
  return lines;
}

export function importedNameOf(bindings: readonly { readonly kind: 'default' | 'namespace' | 'named'; readonly imported: string }[]): ImportedName | undefined {
  const first = bindings.find((binding) => binding.kind !== 'namespace');
  if (first === undefined) {
    return undefined;
  }
  if (first.kind === 'default' || first.imported === 'default') {
    return { kind: 'default' };
  }
  assert(first.kind === 'named', 'importedNameOf: a binding that is not a namespace is default or named');
  return { kind: 'named', name: first.imported };
}

export function lineSpan(text: string, from: number, to: number): DeclarationLines {
  assert(Number.isSafeInteger(from), 'lineSpan: an offset is a whole number');
  assert(Number.isSafeInteger(to), 'lineSpan: an offset is a whole number');
  assert(from >= 0, 'lineSpan: a span starts inside the text');
  assert(from <= to, 'lineSpan: a span ends on or after its start');
  assert(to <= text.length, 'lineSpan: a span ends inside the text');
  const line = lineCount(text.slice(0, from));
  const end = to > from && text[to - 1] === '\n' ? to - 1 : to;
  const lineLast = line + lineCount(text.slice(from, end)) - 1;
  assert(lineLast >= line, 'lineSpan: the last line is not before the first');
  return { line, lineLast };
}

export function exportPairs(group: string): readonly { readonly local: string; readonly exported: string }[] {
  const inner = group.replace(/^\s*\{/, '').replace(/\}\s*$/, '');
  const pairs: { readonly local: string; readonly exported: string }[] = [];
  for (const item of inner.split(',')) {
    const match = /^\s*(?:type\s+)?([\w$]+|"[^"]*"|'[^']*')(?:\s+as\s+([\w$]+|"[^"]*"|'[^']*'))?\s*$/.exec(item);
    if (match !== null) {
      const local = unquote(match[1] ?? '');
      pairs.push({ local, exported: unquote(match[2] ?? local) });
    }
  }
  assert(pairs.length <= inner.length + 1, 'exportPairs: an export list has at most one name per character');
  return pairs;
}

function validName(name: unknown): boolean {
  if (typeof name !== 'string') {
    return false;
  }
  return IDENTIFIER.test(name);
}

function lineCount(text: string): number {
  let breaks = 0;
  for (let index = text.indexOf('\n'); index !== -1; index = text.indexOf('\n', index + 1)) {
    breaks += 1;
  }
  return breaks + 1;
}

function unquote(name: string): string {
  return /^["'].*["']$/.test(name) ? name.slice(1, -1) : name;
}

interface ModuleShape {
  readonly declared: ReadonlyMap<string, SyntaxNode>;
  readonly exported: ReadonlyMap<string, Export>;
}

type Export = { readonly kind: 'statement'; readonly node: SyntaxNode } | { readonly kind: 'local'; readonly name: string } | { readonly kind: 'elsewhere' };

function exportedStatement(shape: ModuleShape, wanted: ImportedName): SyntaxNode | undefined {
  const key = wanted.kind === 'default' ? 'default' : wanted.name;
  const exported = shape.exported.get(key);
  if (exported === undefined) {
    return wanted.kind === 'named' ? shape.declared.get(wanted.name) : undefined;
  }
  switch (exported.kind) {
    case 'statement':
      return exported.node;
    case 'local':
      return shape.declared.get(exported.name);
    case 'elsewhere':
      return undefined;
    default: {
      const exhaustive: never = exported;
      return exhaustive;
    }
  }
}

function readModule(top: SyntaxNode, module: { readonly text: string; readonly wanted: ImportedName }): ModuleShape {
  const { text, wanted } = module;
  const key = wanted.kind === 'default' ? 'default' : wanted.name;
  const declared = new Map<string, SyntaxNode>();
  const exported = new Map<string, Export>();
  const declare = (name: string, statement: SyntaxNode): void => {
    if (!declared.has(name)) {
      declared.set(name, statement);
    }
  };
  const note = (name: string, value: Export): void => {
    if (!exported.has(name)) {
      exported.set(name, value);
    }
  };
  let statement = top.firstChild;
  const statementsMax = text.length + 1;
  for (let count = 0; statement !== null && count < statementsMax; count += 1) {
    if (exported.get(key)?.kind === 'statement') {
      break;
    }
    const inner = declarationOf(statement);
    if (statement.name === 'ExportDeclaration') {
      if (statement.getChild('default') !== null) {
        const local = statement.getChild('VariableName');
        if (local === null) {
          note('default', { kind: 'statement', node: statement });
        } else {
          note('default', { kind: 'local', name: text.slice(local.from, local.to) });
        }
        for (const name of inner === undefined ? [] : declaredNames(inner, text)) {
          declare(name, statement);
        }
      } else if (inner !== undefined) {
        for (const name of declaredNames(inner, text)) {
          declare(name, statement);
          note(name, { kind: 'statement', node: statement });
        }
      } else {
        const group = statement.getChild('ExportGroup');
        const elsewhere = statement.getChild('from') !== null;
        if (group !== null) {
          for (const pair of exportPairs(text.slice(group.from, group.to))) {
            note(pair.exported, elsewhere ? { kind: 'elsewhere' } : { kind: 'local', name: pair.local });
          }
        } else {
          const alias = statement.getChild('VariableName');
          if (alias !== null) {
            note(text.slice(alias.from, alias.to), { kind: 'elsewhere' });
          }
        }
      }
    } else {
      for (const name of inner === undefined ? [] : declaredNames(inner, text)) {
        declare(name, statement);
      }
    }
    statement = statement.nextSibling;
  }
  return { declared, exported };
}

const DECLARATIONS: ReadonlySet<string> = new Set([
  'FunctionDeclaration',
  'ClassDeclaration',
  'VariableDeclaration',
  'InterfaceDeclaration',
  'TypeAliasDeclaration',
  'EnumDeclaration',
  'NamespaceDeclaration',
  'AmbientFunctionDeclaration',
]);

function declarationOf(statement: SyntaxNode): SyntaxNode | undefined {
  if (DECLARATIONS.has(statement.name)) {
    return statement;
  }
  let node: SyntaxNode | undefined = statement;
  for (let depth = 0; node !== undefined && depth < 2; depth += 1) {
    const children: readonly SyntaxNode[] = node.getChildren('AmbientDeclaration');
    const declaration = declarationChild(node);
    if (declaration !== undefined) {
      return declaration;
    }
    node = children[0];
  }
  return undefined;
}

function declarationChild(node: SyntaxNode): SyntaxNode | undefined {
  for (let child = node.firstChild; child !== null; child = child.nextSibling) {
    if (DECLARATIONS.has(child.name)) {
      return child;
    }
  }
  return undefined;
}

function declaredNames(declaration: SyntaxNode, text: string): readonly string[] {
  if (declaration.name !== 'VariableDeclaration') {
    const name = declaration.getChild('VariableDefinition') ?? declaration.getChild('TypeDefinition');
    return name === null ? [] : [text.slice(name.from, name.to)];
  }
  const names: string[] = [];
  for (let child = declaration.firstChild; child !== null; child = child.nextSibling) {
    if (child.name === 'VariableDefinition') {
      names.push(text.slice(child.from, child.to));
    } else if (child.name === 'ObjectPattern' || child.name === 'ArrayPattern') {
      names.push(...patternNames(child, text));
    }
  }
  return names;
}

function patternNames(pattern: SyntaxNode, text: string): readonly string[] {
  const names: string[] = [];
  const cursor = pattern.cursor();
  const stepsMax = pattern.to - pattern.from + 1;
  for (let steps = 0; steps < stepsMax; steps += 1) {
    if (cursor.name === 'VariableDefinition') {
      names.push(text.slice(cursor.from, cursor.to));
    } else if (cursor.name === 'PatternProperty') {
      const key = cursor.node.getChild('PropertyName');
      if (key !== null && cursor.node.getChild(':') === null) {
        names.push(text.slice(key.from, key.to));
      }
    }
    if (!cursor.next() || cursor.from >= pattern.to) {
      break;
    }
  }
  return names;
}

function leadingCommentStart(statement: SyntaxNode, text: string): number {
  let from = statement.from;
  let previous = statement.prevSibling;
  const stepsMax = statement.from + 1;
  for (let count = 0; previous !== null && count < stepsMax; count += 1) {
    if (previous.name !== 'BlockComment' && previous.name !== 'LineComment') {
      break;
    }
    const gap = text.slice(previous.to, from);
    if (gap.trim() !== '' || lineCount(gap) > 2) {
      break;
    }
    from = previous.from;
    previous = previous.prevSibling;
  }
  assert(from <= statement.from, 'leadingCommentStart: a comment starts before its statement');
  assert(from >= 0, 'leadingCommentStart: a comment starts inside the text');
  return from;
}
