import { assert } from '../../core/assert';
import { LIMITS } from '../../core/limits';
import { readFile, type FileCode } from '../variableRename';
import type { PageNode } from '../../page/pageNode';
import { frontmatterSpan, maskedFile } from './readInventory';
import { allNodes, childrenOf, rangeOf } from './pageNodes';
import { disjointChanges, wholeLines } from './textChanges';
import type { FrontmatterInventory, ManagerPlan, Span, TextChange } from './managerTypes';

export interface RemovalScope {
  readonly withUses: boolean;
}

export function planRemoveImport(file: FileCode, inventory: FrontmatterInventory, order: number, scope: RemovalScope): ManagerPlan {
  const entry = inventory.imports[order];
  if (entry === undefined) {
    return { ok: false, problem: { code: 'not-found' } };
  }
  assert(entry.order === order, 'An import is listed at its own order');
  const names = entry.bindings.map((binding) => binding.local);
  return removal(file, { statement: entry.statement, names, scope });
}

export function planRemoveVariable(file: FileCode, inventory: FrontmatterInventory, name: string, scope: RemovalScope): ManagerPlan {
  const variable = inventory.variables.find((candidate) => candidate.name === name);
  if (variable === undefined) {
    return { ok: false, problem: { code: 'not-found' } };
  }
  if (variable.shared) {
    return { ok: false, problem: { code: 'shared-declaration', name } };
  }
  return removal(file, { statement: variable.statement, names: [name], scope });
}

function removal(file: FileCode, what: { readonly statement: Span; readonly names: readonly string[]; readonly scope: RemovalScope }): ManagerPlan {
  const { statement, names, scope } = what;
  const changes: TextChange[] = [{ ...wholeLines(file.source, statement), text: '' }];
  if (scope.withUses && names.length > 0) {
    const uses = removalsOfUses(file, { names, statement });
    if (!uses.ok) {
      return uses;
    }
    changes.push(...uses.changes);
  }
  return { ok: true, changes: disjointChanges(changes) };
}

function removalsOfUses(file: FileCode, what: { readonly names: readonly string[]; readonly statement: Span }): ManagerPlan {
  const span = frontmatterSpan(file);
  assert(span !== undefined, 'A removal is planned on a page with frontmatter');
  const read = readFile(maskedFile(file));
  const wanted = new Set(what.names);
  const nodes = indexNodes(file.model.nodes);
  const changes: TextChange[] = [];
  const blocked: number[] = [];
  for (const site of read.tagSites) {
    if (wanted.has(site.name)) {
      const node = nodes.get(site.nodeId);
      const range = node === undefined ? undefined : rangeOf(node);
      if (range === undefined) {
        blocked.push(lineOf(file.source, site.from));
      } else {
        changes.push({ ...wholeLines(file.source, range), text: '' });
      }
    }
  }
  for (const use of read.uses) {
    if (!wanted.has(use.name)) {
      continue;
    }
    if (use.from >= what.statement.from && use.to <= what.statement.to) {
      continue;
    }
    const unit = use.from < span.to ? undefined : removableUnit(file, { use, nodes: file.model.nodes, name: use.name });
    if (unit === undefined) {
      blocked.push(lineOf(file.source, use.from));
    } else {
      changes.push({ ...unit, text: '' });
    }
  }
  for (const name of read.codeTags) {
    if (wanted.has(name)) {
      blocked.push(lineOf(file.source, file.source.indexOf(`<${name}`, span.to)));
    }
  }
  if (blocked.length > 0) {
    const name = what.names[0] ?? '';
    return { ok: false, problem: { code: 'uses-in-code', name, lines: [...new Set(blocked)].sort((first, second) => first - second) } };
  }
  return { ok: true, changes };
}

interface UseAt {
  readonly name: string;
  readonly use: { readonly from: number; readonly to: number; readonly form: string };
  readonly nodes: readonly PageNode[];
}

function removableUnit(file: FileCode, at: UseAt): Span | undefined {
  const node = innermostNode(at.nodes, at.use.from, at.use.to);
  if (node === undefined) {
    return undefined;
  }
  if (node.kind === 'expr') {
    const range = rangeOf(node);
    if (range === undefined) {
      return undefined;
    }
    const inner = file.source.slice(range.from, range.to).replace(/^\{|\}$/g, '');
    return readsOnly(inner, at.name) ? wholeLines(file.source, range) : undefined;
  }
  if (node.kind !== 'element' && node.kind !== 'component') {
    return undefined;
  }
  const attribute = (node.attrSpans ?? []).find((candidate) => candidate.span.start <= at.use.from && at.use.to <= candidate.span.end);
  if (attribute === undefined) {
    return undefined;
  }
  const text = file.source.slice(attribute.span.start, attribute.span.end);
  const value =
    attribute.type === 'expr' || attribute.type === 'spread'
      ? file.source.slice(attribute.valueSpan.start, attribute.valueSpan.end)
      : text.replace(/^\{|\}$/g, '');
  if (!readsOnly(value, at.name)) {
    return undefined;
  }
  const spaces = /[ \t\r\n]*$/.exec(file.source.slice(0, attribute.span.start))?.[0].length ?? 0;
  return { from: attribute.span.start - spaces, to: attribute.span.end };
}

function readsOnly(code: string, name: string): boolean {
  const trimmed = code.trim();
  if (!trimmed.startsWith(name)) {
    return false;
  }
  return /^(\??\.[\p{ID_Start}$_][\p{ID_Continue}$]*|\[\s*(?:"[^"]*"|'[^']*'|\d+)\s*\])*$/u.test(trimmed.slice(name.length));
}

function innermostNode(nodes: readonly PageNode[], from: number, to: number): PageNode | undefined {
  let found: PageNode | undefined;
  let level: readonly PageNode[] = nodes;
  for (let depth = 0; depth <= LIMITS.treeDepthMax; depth++) {
    const next = level.find((node) => {
      const range = rangeOf(node);
      return range !== undefined && range.from <= from && to <= range.to;
    });
    if (next === undefined) {
      return found;
    }
    found = next;
    level = childrenOf(next);
  }
  return found;
}

function indexNodes(nodes: readonly PageNode[]): ReadonlyMap<string, PageNode> {
  return new Map(allNodes(nodes).map((node) => [node.id, node]));
}

function lineOf(source: string, offset: number): number {
  let line = 1;
  for (let at = source.indexOf('\n'); at !== -1 && at < offset; at = source.indexOf('\n', at + 1)) {
    line++;
  }
  return line;
}
