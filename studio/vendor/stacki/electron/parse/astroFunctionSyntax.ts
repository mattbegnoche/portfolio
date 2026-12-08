import ts from 'typescript';
import { assert } from '../../shared/core/assert';
import { LIMITS } from '../../shared/core/limits';
import { TEMPLATE_CODE_LIMITS } from '../../shared/page/templateCodeTypes';
import { isJsxRoot, mapDiagnosticsAccepted, mapSourceFile, siblingRun, unwrapExpression } from './astroMapSyntax';

export type FunctionHoleKind = 'markup' | 'expression';

export interface FunctionHole {
  readonly start: number;
  readonly end: number;
  readonly kind: FunctionHoleKind;
}

export interface FunctionSyntax {
  readonly holes: readonly FunctionHole[];
}

type FunctionLike = ts.ArrowFunction | ts.FunctionExpression;

type Span = { readonly start: number; readonly end: number };

export function readFunctionSyntax(source: string): FunctionSyntax | undefined {
  if (source.length > TEMPLATE_CODE_LIMITS.sourceCharsMax) {
    return undefined;
  }
  if (!source.includes('<')) {
    return undefined;
  }
  if (!/=>|\bfunction\b/.test(source)) {
    return undefined;
  }
  const syntax = mapSourceFile(source);
  if (syntax === undefined) {
    return undefined;
  }
  const statement = syntax.statements[0];
  if (syntax.statements.length !== 1 || statement === undefined || !ts.isExpressionStatement(statement)) {
    return undefined;
  }
  const hosts = hostFunctions(statement.expression);
  if (hosts === undefined || hosts.length === 0) {
    return undefined;
  }
  const holes: FunctionHole[] = [];
  const runs: Span[] = [];
  for (const host of hosts) {
    const found = hostHoles(host, syntax, runs);
    if (found === undefined) {
      return undefined;
    }
    holes.push(...found);
    if (holes.length > TEMPLATE_CODE_LIMITS.markupRootsMax) {
      return undefined;
    }
  }
  if (holes.length === 0) {
    return undefined;
  }
  holes.sort((left, right) => left.start - right.start);
  for (let index = 1; index < holes.length; index++) {
    const previous = holes[index - 1];
    const hole = holes[index];
    assert(previous !== undefined, 'readFunctionSyntax: the previous hole is in bounds');
    assert(hole !== undefined, 'readFunctionSyntax: the hole is in bounds');
    assert(previous.end <= hole.start, 'readFunctionSyntax: holes never overlap');
  }
  if (!markupCovered(statement.expression, holes, syntax)) {
    return undefined;
  }
  if (!mapDiagnosticsAccepted(syntax, holes, runs)) {
    return undefined;
  }
  return { holes };
}

function hostFunctions(expression: ts.Expression): readonly FunctionLike[] | undefined {
  const hosts: FunctionLike[] = [];
  const pending: ts.Node[] = [expression];
  for (let index = 0; index < pending.length; index++) {
    if (index >= TEMPLATE_CODE_LIMITS.nodesVisitedMax) {
      return undefined;
    }
    const node = pending[index];
    assert(node !== undefined, 'hostFunctions: the traversal index is in bounds');
    if (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) {
      if (ts.isFunctionExpression(node) && node.asteriskToken !== undefined) {
        return undefined;
      }
      if (calledWhereWritten(node)) {
        hosts.push(node);
      }
      continue;
    }
    node.forEachChild((child) => {
      pending.push(child);
    });
  }
  return hosts;
}

function calledWhereWritten(written: FunctionLike): boolean {
  let outer: ts.Node = written;
  for (let depth = 0; depth <= LIMITS.treeDepthMax && ts.isParenthesizedExpression(outer.parent); depth++) {
    outer = outer.parent;
  }
  const call = outer.parent;
  if (!ts.isCallExpression(call)) {
    return false;
  }
  if (call.expression === outer) {
    return true;
  }
  if (call.arguments[0] !== outer) {
    return false;
  }
  return ts.isPropertyAccessExpression(call.expression) && call.expression.name.text === 'then';
}

function hostHoles(host: FunctionLike, syntax: ts.SourceFile, runs: Span[]): readonly FunctionHole[] | undefined {
  const body = host.body;
  if (!ts.isBlock(body)) {
    return returnHoles(body, syntax, runs);
  }
  const holes: FunctionHole[] = [];
  const pending: ts.Node[] = [body];
  for (let index = 0; index < pending.length; index++) {
    if (index >= TEMPLATE_CODE_LIMITS.nodesVisitedMax) {
      return undefined;
    }
    const node = pending[index];
    assert(node !== undefined, 'hostHoles: the traversal index is in bounds');
    if (ts.isReturnStatement(node)) {
      if (node.expression !== undefined) {
        holes.push(...returnHoles(node.expression, syntax, runs));
      }
      continue;
    }
    if (ts.isFunctionLike(node) || ts.isClassLike(node)) {
      continue;
    }
    node.forEachChild((child) => {
      pending.push(child);
    });
  }
  return holes;
}

function returnHoles(returned: ts.Expression, syntax: ts.SourceFile, runs: Span[]): readonly FunctionHole[] {
  const expression = unwrapExpression(returned);
  if (isJsxRoot(expression)) {
    return [{ ...spanOf(expression, syntax), kind: 'markup' }];
  }
  const run = siblingRun(expression);
  if (run !== undefined) {
    runs.push(spanOf(expression, syntax));
    return run.map((root) => ({ ...spanOf(root, syntax), kind: 'markup' }));
  }
  if (!holdsMarkup(expression)) {
    return [];
  }
  return [{ ...spanOf(expression, syntax), kind: 'expression' }];
}

function holdsMarkup(root: ts.Node): boolean {
  const pending: ts.Node[] = [root];
  for (let index = 0; index < pending.length && index < TEMPLATE_CODE_LIMITS.nodesVisitedMax; index++) {
    const node = pending[index];
    assert(node !== undefined, 'holdsMarkup: the traversal index is in bounds');
    if (isJsxRoot(node)) {
      return true;
    }
    node.forEachChild((child) => {
      pending.push(child);
    });
  }
  return pending.length >= TEMPLATE_CODE_LIMITS.nodesVisitedMax;
}

function markupCovered(expression: ts.Expression, holes: readonly FunctionHole[], syntax: ts.SourceFile): boolean {
  const pending: ts.Node[] = [expression];
  for (let index = 0; index < pending.length; index++) {
    if (index >= TEMPLATE_CODE_LIMITS.nodesVisitedMax) {
      return false;
    }
    const node = pending[index];
    assert(node !== undefined, 'markupCovered: the traversal index is in bounds');
    if (isJsxRoot(node)) {
      const span = spanOf(node, syntax);
      if (!holes.some((hole) => hole.start <= span.start && span.end <= hole.end)) {
        return false;
      }
      continue;
    }
    node.forEachChild((child) => {
      pending.push(child);
    });
  }
  return true;
}

function spanOf(node: ts.Node, syntax: ts.SourceFile): Span {
  const start = node.getStart(syntax) - 1;
  const end = node.end - 1;
  assert(start >= 0, 'spanOf: a node starts after the synthetic parenthesis');
  assert(start < end, 'spanOf: a node covers some text');
  return { start, end };
}
