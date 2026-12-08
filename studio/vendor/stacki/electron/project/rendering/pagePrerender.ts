import ts from 'typescript';
import { assert } from '../../../shared/core/assert';
import { err, ok, type Result } from '../../../shared/core/result';
import { projectDefaultMode, type PageRendering, type ProjectRendering, type RenderingMode } from '../../../shared/properties/pageRendering';

export const PRERENDER_LIMITS = {
  frontmatterCharsMax: 512 * 1024,
} as const satisfies Record<string, number>;

export type PrerenderExport =
  | { readonly kind: 'none' }
  | { readonly kind: 'literal'; readonly value: boolean; readonly start: number; readonly end: number }
  | { readonly kind: 'code' };

interface Frontmatter {
  readonly bodyStart: number;
  readonly body: string;
  readonly eol: string;
}

const FENCE = /^---(\r?\n)(?:---|([\s\S]*?)\r?\n---)(?=\r?\n|$)/;

function frontmatterOf(text: string): Frontmatter | undefined {
  const offset = text.startsWith('﻿') ? 1 : 0;
  const match = FENCE.exec(text.slice(offset));
  if (match === null) {
    return undefined;
  }
  const eol = match[1] ?? '\n';
  return { bodyStart: offset + 3 + eol.length, body: match[2] ?? '', eol };
}

export function readPrerender(text: string): PrerenderExport {
  const frontmatter = frontmatterOf(text);
  if (frontmatter === undefined || !frontmatter.body.includes('prerender')) {
    return { kind: 'none' };
  }
  if (frontmatter.body.length > PRERENDER_LIMITS.frontmatterCharsMax) {
    return { kind: 'code' };
  }
  const source = ts.createSourceFile('frontmatter.ts', frontmatter.body, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const found: PrerenderExport[] = [];
  for (const statement of source.statements) {
    const exported = exportedPrerender(statement, frontmatter.bodyStart);
    if (exported !== undefined) {
      found.push(exported);
    }
  }
  const [only] = found;
  if (only === undefined) {
    return { kind: 'none' };
  }
  return found.length === 1 ? only : { kind: 'code' };
}

function exportedPrerender(statement: ts.Statement, offset: number): PrerenderExport | undefined {
  if (ts.isExportDeclaration(statement)) {
    const clause = statement.exportClause;
    const named = clause !== undefined && ts.isNamedExports(clause) ? clause.elements.some((element) => element.name.text === 'prerender') : false;
    return named || clause === undefined ? { kind: 'code' } : undefined;
  }
  if (!ts.isVariableStatement(statement)) {
    return undefined;
  }
  const declaration = statement.declarationList.declarations.find((each) => ts.isIdentifier(each.name) && each.name.text === 'prerender');
  const exported = statement.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword) ?? false;
  if (declaration === undefined || !exported) {
    return undefined;
  }
  const constant = (statement.declarationList.flags & ts.NodeFlags.Const) !== 0;
  const initializer = declaration.initializer;
  if (!constant || initializer === undefined) {
    return { kind: 'code' };
  }
  if (initializer.kind === ts.SyntaxKind.TrueKeyword || initializer.kind === ts.SyntaxKind.FalseKeyword) {
    const start = offset + initializer.getStart();
    return { kind: 'literal', value: initializer.kind === ts.SyntaxKind.TrueKeyword, start, end: offset + initializer.end };
  }
  return { kind: 'code' };
}

export function hasStaticPaths(text: string): boolean {
  const frontmatter = frontmatterOf(text);
  return frontmatter !== undefined && /\bgetStaticPaths\b/.test(frontmatter.body);
}

export function pageRenderingOf(text: string, project: ProjectRendering): PageRendering {
  const exported = readPrerender(text);
  switch (exported.kind) {
    case 'literal':
      return exported.value ? 'static' : 'server';
    case 'code':
      return 'unknown';
    case 'none':
      return projectDefaultMode(project) ?? 'unknown';
    default: {
      const exhaustive: never = exported;
      return exhaustive;
    }
  }
}

export type PrerenderRefusal = 'code';

export function setPrerender(text: string, mode: RenderingMode, project: ProjectRendering): Result<string, PrerenderRefusal> {
  const exported = readPrerender(text);
  const literal = mode === 'static' ? 'true' : 'false';
  switch (exported.kind) {
    case 'code':
      return err('code');
    case 'literal': {
      if (exported.value === (mode === 'static')) {
        return ok(text);
      }
      const next = text.slice(0, exported.start) + literal + text.slice(exported.end);
      return ok(checked(next, mode));
    }
    case 'none': {
      if (projectDefaultMode(project) === mode) {
        return ok(text);
      }
      const frontmatter = frontmatterOf(text);
      if (frontmatter === undefined) {
        const eol = text.includes('\r\n') ? '\r\n' : '\n';
        const offset = text.startsWith('﻿') ? 1 : 0;
        const fence = `---${eol}export const prerender = ${literal};${eol}---${eol}`;
        return ok(checked(text.slice(0, offset) + fence + text.slice(offset), mode));
      }
      const line = `export const prerender = ${literal};${frontmatter.eol}`;
      return ok(checked(text.slice(0, frontmatter.bodyStart) + line + text.slice(frontmatter.bodyStart), mode));
    }
    default: {
      const exhaustive: never = exported;
      return exhaustive;
    }
  }
}

function checked(next: string, mode: RenderingMode): string {
  const read = readPrerender(next);
  assert(read.kind === 'literal', 'A prerender edit reads back as a literal');
  assert(read.value === (mode === 'static'), 'A prerender edit reads back as the chosen mode');
  return next;
}
