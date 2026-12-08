import ts from 'typescript';
import { assert } from '../../shared/core/assert';
import { ok, type Result } from '../../shared/core/result';
import { parseCountedTemplate, queueTemplateChildren, sourceLineAt, type TemplateAttribute, type TemplateNode } from './templateWalk';
import { isAstroProps, readPropertySyntax, syntaxNodes, type SourceEdit } from './propertySyntax';

export interface PropertyReadTarget {
  readonly local: string | undefined;
  readonly name: string | undefined;
  readonly holders: ReadonlySet<string>;
}

export interface ReadOrigin {
  readonly source: string;
  readonly removed: readonly SourceEdit[];
}

export function propertyReadLines(source: string, target: PropertyReadTarget, origin?: ReadOrigin): Result<readonly number[]> {
  const document = readPropertySyntax(source);
  const offsets: number[] = readsInCode(document.syntax, target).map((position) => document.start + position);
  const template = templateReads(source, target);
  if (!template.ok) {
    return template;
  }
  offsets.push(...template.value);
  const original = origin ?? { source, removed: [] };
  const lines = [...new Set(offsets.map((position) => lineAt(original.source, originalOffset(position, original.removed))))].sort(
    (first, second) => first - second,
  );
  assert(
    lines.every((line) => line >= 1),
    'Read lines are 1-based',
  );
  assert(lines.length <= offsets.length, 'Each line is listed once');
  return ok(lines);
}

function originalOffset(position: number, removed: readonly SourceEdit[]): number {
  let offset = position;
  for (const edit of [...removed].sort((first, second) => first.start - second.start)) {
    assert(edit.text === '', 'Only removed ranges are mapped back');
    if (offset >= edit.start) {
      offset += edit.end - edit.start;
    }
  }
  return offset;
}

export function lineAt(source: string, position: number): number {
  assert(position >= 0, 'A line is asked for inside the source');
  assert(position <= source.length, 'A line is asked for inside the source');
  return sourceLineAt(source, position);
}

export function parseTemplate(source: string): Result<TemplateNode> {
  const template = parseCountedTemplate(source);
  return template.ok ? ok(template.value.root) : template;
}

function readsInCode(syntax: ts.Node, target: PropertyReadTarget): readonly number[] {
  const offsets: number[] = [];
  for (const node of syntaxNodes(syntax)) {
    if (ts.isIdentifier(node) && node.text === target.local && identifierReads(node)) {
      offsets.push(node.getStart());
    } else if (ts.isPropertyAccessExpression(node) && node.name.text === target.name && holdsProps(node.expression, target)) {
      offsets.push(node.getStart());
    } else if (target.name !== undefined && ts.isElementAccessExpression(node) && holdsProps(node.expression, target)) {
      const key = node.argumentExpression;
      if (!ts.isStringLiteralLike(key) || key.text === target.name) {
        offsets.push(node.getStart());
      }
    }
  }
  return offsets;
}

function holdsProps(expression: ts.Expression, target: PropertyReadTarget): boolean {
  if (isAstroProps(expression)) {
    return true;
  }
  return ts.isIdentifier(expression) && target.holders.has(expression.text);
}

function identifierReads(node: ts.Identifier): boolean {
  const parent = node.parent;
  if (ts.isPropertyAccessExpression(parent)) {
    return parent.expression === node;
  }
  if (ts.isQualifiedName(parent)) {
    return parent.left === node;
  }
  if (ts.isPropertyAssignment(parent) || ts.isPropertySignature(parent) || ts.isPropertyDeclaration(parent) || ts.isMethodDeclaration(parent)) {
    return parent.name !== node;
  }
  if (ts.isBindingElement(parent)) {
    return parent.propertyName !== node && parent.name !== node;
  }
  if (ts.isJsxAttribute(parent)) {
    return parent.name !== node;
  }
  return true;
}

function templateReads(source: string, target: PropertyReadTarget): Result<readonly number[]> {
  const template = parseCountedTemplate(source);
  if (!template.ok) {
    return template;
  }
  const offsets: number[] = [];
  const pending: { readonly node: TemplateNode; readonly expression: boolean }[] = [{ node: template.value.root, expression: false }];
  for (let index = 0; index < pending.length; index += 1) {
    const entry = pending[index];
    assert(entry !== undefined, 'Queued template node exists');
    const node = entry.node;
    if ('attributes' in node) {
      for (const attribute of node.attributes) {
        offsets.push(...attributeReads(source, attribute, target));
      }
    }
    if (entry.expression && node.type === 'text') {
      offsets.push(...fragmentReads(node.value, node.start, target));
    }
    if ('children' in node) {
      if (node.type === 'element' && ['script', 'style'].includes(node.name)) {
        continue;
      }
      const expression = node.type === 'expression';
      queueTemplateChildren(pending, node.children, template.value.nodeCount, (child) => ({ node: child, expression }));
    }
  }
  return ok(offsets);
}

function attributeReads(source: string, attribute: TemplateAttribute, target: PropertyReadTarget): readonly number[] {
  const start = attribute.start;
  switch (attribute.kind) {
    case 'shorthand':
      return attribute.name === target.local ? [start] : [];
    case 'spread':
      return fragmentReads(attribute.name, start, target);
    case 'expression':
    case 'template-literal': {
      const position = source.indexOf(attribute.value, start + attribute.name.length);
      if (position < 0) {
        return [start];
      }
      return attribute.kind === 'template-literal'
        ? fragmentReads(`\`${attribute.value}\``, position - 1, target)
        : fragmentReads(attribute.value, position, target);
    }
    case 'quoted':
    case 'empty':
      return [];
    default: {
      const exhaustive: never = attribute.kind;
      return exhaustive;
    }
  }
}

function fragmentReads(code: string, start: number, target: PropertyReadTarget): readonly number[] {
  const local = target.local !== undefined && code.includes(target.local);
  const named = target.name !== undefined && code.includes(target.name);
  if (!local && !named) {
    return [];
  }
  const syntax = ts.createSourceFile('fragment.tsx', code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  return readsInCode(syntax, target).map((position) => start + position);
}
