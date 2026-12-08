
import { assert } from '../../core/assert';
import { err, ok, type Result } from '../../core/result';
import { extensionOf } from './formatterRegistry';

export type FormatFragment = 'file' | 'css' | 'declarations' | 'script' | 'expression';
export const FORMAT_FRAGMENTS: readonly FormatFragment[] = ['file', 'css', 'declarations', 'script', 'expression'];

export interface WrappedFragment {
  readonly path: string;
  readonly text: string;
}

const EXPRESSION_HEAD = 'const __stackiExpression = ';
const RULE_HEAD = '.__stackiDeclarations {';
const FRAGMENT_EXTENSIONS: Readonly<Record<Exclude<FormatFragment, 'file'>, string>> = {
  css: '.css',
  declarations: '.css',
  script: '.ts',
  expression: '.tsx',
};

export function wrapFragment(fragment: FormatFragment, path: string, text: string): WrappedFragment {
  if (fragment === 'file') {
    return { path, text };
  }
  const extension = extensionOf(path);
  const stem = extension === '' ? path : path.slice(0, path.length - extension.length);
  let wrapped = text;
  if (fragment === 'expression') {
    wrapped = `${EXPRESSION_HEAD}(\n${text}\n);\n`;
  } else if (fragment === 'declarations') {
    wrapped = `${RULE_HEAD}\n${text}\n}\n`;
  }
  assert(stem.length > 0, 'wrapFragment: a fragment has a path to stand beside');
  assert(wrapped.includes(text), 'wrapFragment: the wrapped text holds the fragment');
  return { path: `${stem}${FRAGMENT_EXTENSIONS[fragment]}`, text: wrapped };
}

export function unwrapFragment(fragment: FormatFragment, original: string, formatted: string): Result<string, 'unwrap'> {
  if (fragment === 'file') {
    return ok(formatted);
  }
  let body: string | undefined = formatted;
  if (fragment === 'expression') {
    body = unwrapExpression(formatted);
  } else if (fragment === 'declarations') {
    body = unwrapDeclarations(formatted);
  }
  if (body === undefined) {
    return err('unwrap');
  }
  const trimmed = body.replace(/\n+$/, '');
  const ending = /\n$/.test(original) ? '\n' : '';
  return ok(`${trimmed}${ending}`);
}

function unwrapExpression(formatted: string): string | undefined {
  if (!formatted.startsWith(EXPRESSION_HEAD)) {
    return undefined;
  }
  let body = formatted.slice(EXPRESSION_HEAD.length).trimEnd();
  if (body.endsWith(';')) {
    body = body.slice(0, -1);
  }
  if (body.startsWith('(\n') && body.endsWith('\n)')) {
    body = dedent(body.slice(2, -2));
  }
  return body.length === 0 ? undefined : body;
}

function unwrapDeclarations(formatted: string): string | undefined {
  if (!formatted.startsWith(RULE_HEAD)) {
    return undefined;
  }
  const close = formatted.trimEnd().lastIndexOf('}');
  if (close < RULE_HEAD.length) {
    return undefined;
  }
  return dedent(
    formatted
      .slice(RULE_HEAD.length, close)
      .replace(/^\n/, '')
      .replace(/\n[ \t]*$/, ''),
  );
}

function dedent(text: string): string {
  const lines = text.split('\n');
  const indents = lines.filter((line) => line.trim().length > 0).map((line) => /^[ \t]*/.exec(line)?.[0].length ?? 0);
  const common = indents.reduce((least, width) => Math.min(least, width), indents[0] ?? 0);
  return lines.map((line) => line.slice(Math.min(common, line.length - line.trimStart().length))).join('\n');
}
