import ts from 'typescript';
import { assert } from '../../shared/core/assert';
import { LOOP_TAIL_LIMITS, readLoopTail, readLoopTailStep } from '../../shared/page/loopTail';
import { mapSourceFile, unwrapExpression } from './astroMapSyntax';

export interface MapTailSplit {
  readonly core: string;
  readonly tail: string;
}

export function splitMapTail(source: string): MapTailSplit | undefined {
  if (!source.includes('flatMap')) {
    if (!source.includes('filter')) {
      return undefined;
    }
  }
  const syntax = mapSourceFile(source);
  if (syntax === undefined) {
    return undefined;
  }
  const statement = syntax.statements[0];
  if (statement === undefined || syntax.statements.length !== 1 || !ts.isExpressionStatement(statement)) {
    return undefined;
  }
  let current = unwrapExpression(statement.expression);
  let steps = 0;
  for (let index = 0; index < LOOP_TAIL_LIMITS.stepsMax; index++) {
    const object = tailStepObject(current, source);
    if (object === undefined) {
      break;
    }
    current = object;
    steps += 1;
  }
  if (steps === 0) {
    return undefined;
  }
  if (!isLoopCall(current)) {
    return undefined;
  }
  const coreEnd = current.end - 1;
  assert(coreEnd > 0, 'A loop call has text');
  assert(coreEnd < source.length, 'A tail follows the loop call');
  const tail = source.slice(coreEnd);
  const read = readLoopTail(tail);
  if (read === undefined) {
    return undefined;
  }
  if (read.length !== steps) {
    return undefined;
  }
  return { core: source.slice(0, coreEnd), tail };
}

function tailStepObject(expression: ts.Expression, source: string): ts.Expression | undefined {
  if (!ts.isCallExpression(expression)) {
    return undefined;
  }
  const callee = expression.expression;
  if (!ts.isPropertyAccessExpression(callee)) {
    return undefined;
  }
  if (callee.questionDotToken !== undefined) {
    return undefined;
  }
  const object = callee.expression;
  const stepText = source.slice(object.end - 1, expression.end - 1);
  const step = readLoopTailStep(stepText);
  if (step === undefined) {
    return undefined;
  }
  if (step.code.length !== stepText.length) {
    return undefined;
  }
  return unwrapExpression(object) === object ? object : undefined;
}

function isLoopCall(expression: ts.Expression): boolean {
  if (!ts.isCallExpression(expression)) {
    return false;
  }
  const callee = expression.expression;
  if (!ts.isPropertyAccessExpression(callee)) {
    return false;
  }
  const name = callee.name.text;
  return name === 'map' || name === 'flatMap';
}
