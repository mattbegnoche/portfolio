import ts from 'typescript';
import { assert } from '../../shared/core/assert';

export function syntaxNodes(root: ts.Node): readonly ts.Node[] {
  const nodes: ts.Node[] = [root];
  for (let index = 0; index < nodes.length; index += 1) {
    const node = nodes[index];
    assert(node !== undefined, 'syntaxNodes: a queued node exists');
    node.forEachChild((child) => {
      assert(child.pos >= node.pos, 'syntaxNodes: a child starts inside its parent');
      assert(child.end <= node.end, 'syntaxNodes: a child ends inside its parent');
      nodes.push(child);
    });
  }
  assert(nodes[0] === root, 'syntaxNodes: the walk starts at the root');
  return nodes;
}

export function isAstroProps(node: ts.Node | undefined): boolean {
  if (!node) {
    return false;
  }
  if (ts.isAsExpression(node) || ts.isParenthesizedExpression(node)) {
    return isAstroPropsUnwrap(node);
  }
  return ts.isPropertyAccessExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'Astro' && node.name.text === 'props';
}
function isAstroPropsUnwrap(node: ts.AsExpression | ts.ParenthesizedExpression): boolean {
  let current: ts.Expression = node;
  for (let wrapper = wrapperOf(current); wrapper !== undefined; wrapper = wrapperOf(current)) {
    assert(wrapper.expression.end <= wrapper.end, 'isAstroPropsUnwrap: the wrapped expression is inside its wrapper');
    current = wrapper.expression;
  }
  return isAstroProps(current);
}

function wrapperOf(node: ts.Expression): ts.AsExpression | ts.ParenthesizedExpression | undefined {
  if (ts.isAsExpression(node)) {
    return node;
  }
  return ts.isParenthesizedExpression(node) ? node : undefined;
}
