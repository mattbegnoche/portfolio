import { lineSpan, type DeclarationLines } from '../declarationLines';
import { assert } from '../../core/assert';
import type { Span } from './managerTypes';

export function frontmatterLines(source: string, frontmatter: Span | undefined, statement: Span): DeclarationLines | undefined {
  if (frontmatter === undefined) {
    return undefined;
  }
  if (statement.from < frontmatter.from || statement.to > frontmatter.to || statement.to > source.length) {
    return undefined;
  }
  assert(frontmatter.from <= frontmatter.to, 'frontmatterLines: the frontmatter ends on or after its start');
  const code = source.slice(frontmatter.from, frontmatter.to);
  const lines = lineSpan(code, statement.from - frontmatter.from, statement.to - frontmatter.from);
  const line = lines.line - 1;
  if (line < 1) {
    return undefined;
  }
  assert(lines.lineLast - 1 >= line, 'frontmatterLines: a statement ends on or after its first line');
  return { line, lineLast: lines.lineLast - 1 };
}
