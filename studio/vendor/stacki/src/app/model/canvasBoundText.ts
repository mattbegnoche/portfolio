
import type { CanvasBoundText, CanvasTextEdit } from '../../features/preview/canvasTextSource';
import { canvasTextTarget } from '../../features/preview/canvasTextSource';
import type { CanvasTextDocument } from '../../features/preview/useCanvasText';
import { requestCanvasTextRefresh } from '../../features/preview/canvasTextRefresh';
import { CANVAS_TEXT_LIMIT } from '../../../shared/properties/canvasText';
import { assert } from '../../../shared/core/assert';
import {
  resolveBoundList,
  resolveBoundText,
  rewriteBoundText,
  type BoundTextBlock,
  type BoundTextEnvironment,
  type BoundTextModule,
  type BoundTextSite,
} from '../../editor/boundText';
import { canvasTypedText } from '../../ui/canvasTextDraft';
import { CANDIDATES_MAX, TARGETS_MAX, candidatesOf, refused, resolvePageTexts, type ListCounter, type LoopHead, type Resolved } from './canvasBoundSites';
import { reportActionToast } from '../../ui/errorNotices';
import { toastTicket, type ToastTicket } from '../../ui/toastRelevance';
import { collectionTexts, type BoundCollectionHost, type CollectionItem } from './canvasCollectionText';

export interface BoundTextHost {
  readonly readModule: (fromFile: string, spec: string) => Promise<BoundTextModule | undefined>;
  readonly readFile: (file: string) => Promise<string | undefined>;
  readonly writeModule?: (write: { readonly file: string; readonly before: string; readonly after: string }) => Promise<void>;
  readonly collections?: BoundCollectionHost;
  readonly undo?: () => Promise<void>;
}

export interface BoundTextWords {
  readonly saved: (path: string, file: string) => string;
  readonly undo: string;
  readonly sourceChanged: string;
}

const siteKey = (site: BoundTextSite): string => `${site.file}\u0000${site.start}`;

export async function canvasBoundEdits(document: CanvasTextDocument, host: BoundTextHost, words: BoundTextWords): Promise<CanvasTextEdit[]> {
  const reads = new Map<string, Promise<BoundTextModule | undefined>>();
  const environment: BoundTextEnvironment = {
    page: { file: document.file, text: document.source },
    readModule: (fromFile, spec) => {
      const key = `${fromFile}\u0000${spec}`;
      const known = reads.get(key) ?? host.readModule(fromFile, spec);
      reads.set(key, known);
      return known;
    },
  };
  const collected = await collectionEdits(document, host, words);
  const resolved = await resolvePageTexts(environment, document.nodes, (candidate) => collected.handled.has(candidate.node));
  const uses = new Map<string, number>();
  for (const entry of resolved) {
    if (entry.outcome.ok) {
      const key = siteKey(entry.outcome.site);
      uses.set(key, (uses.get(key) ?? 0) + 1);
    }
  }
  const edits: CanvasTextEdit[] = [];
  for (const entry of withoutRepeats(resolved)) {
    const edit = entry.outcome.ok ? sourceEdit(document, host, words, entry, entry.outcome.site, uses) : blockedEdit(document, entry, entry.outcome.block);
    if (edit !== undefined) {
      edits.push(edit);
    }
  }
  edits.push(...collected.edits);
  assert(edits.length <= TARGETS_MAX, 'Bound text stays within its target bound');
  return edits;
}

async function collectionEdits(
  document: CanvasTextDocument,
  host: BoundTextHost,
  words: BoundTextWords,
): Promise<{ readonly edits: readonly CanvasTextEdit[]; readonly handled: ReadonlySet<unknown> }> {
  const edits: CanvasTextEdit[] = [];
  const handled = new Set<unknown>();
  const collections = host.collections;
  if (collections === undefined) {
    return { edits, handled };
  }
  for (const candidate of candidatesOf(document.source, document.nodes).slice(0, CANDIDATES_MAX)) {
    const texts = await collectionTexts(document.source, collections, candidate.loops, candidate.expression);
    if (texts === undefined) {
      continue;
    }
    handled.add(candidate.node);
    if (texts.kind === 'duplicate') {
      const blocked = blockedEdit(document, refused(candidate, { reason: 'duplicate', file: texts.file, detail: 'Several entries print the same words.' }), {
        reason: 'duplicate',
        file: texts.file,
        detail: 'Several entries print the same words.',
      });
      if (blocked !== undefined) {
        edits.push(blocked);
      }
      continue;
    }
    for (const [index, item] of texts.items.entries()) {
      const target = canvasTextTarget(candidate.node, candidate.parent, item.value, 'Edit source', document.pathFor);
      if (target !== undefined && edits.length < TARGETS_MAX) {
        edits.push({
          target: { ...target, key: `${target.key}~c${index}` },
          bound: collectionBound(item),
          apply: (value) => commitCollection({ host, words, item, value: canvasTypedText(item.value, value) }),
        });
      }
    }
  }
  return { edits, handled };
}

const collectionBound = (item: CollectionItem): CanvasBoundText => ({
  kind: 'source',
  expression: ['data', ...item.fields].join('.'),
  file: item.file,
  uses: 1,
});

export type BoundCollectionProps =
  | { readonly kind: 'items'; readonly items: readonly { readonly suffix: string; readonly followed: BoundPropText }[] }
  | { readonly kind: 'duplicate'; readonly file: string };

export function boundCollectionReader(
  document: CanvasTextDocument,
  host: BoundTextHost,
  words: BoundTextWords,
): ((loops: readonly LoopHead[], expression: string) => Promise<BoundCollectionProps | undefined>) | undefined {
  const collections = host.collections;
  if (collections === undefined) {
    return undefined;
  }
  return async (loops, expression) => {
    const texts = await collectionTexts(document.source, collections, loops, expression);
    if (texts === undefined || texts.kind === 'duplicate') {
      return texts;
    }
    return {
      kind: 'items',
      items: texts.items.map((item, index) => ({
        suffix: `~c${index}`,
        followed: {
          value: item.value,
          bound: collectionBound(item),
          apply: (typed) => commitCollection({ host, words, item, value: canvasTypedText(item.value, typed) }),
        },
      })),
    };
  };
}

interface CollectionCommit {
  readonly host: BoundTextHost;
  readonly words: BoundTextWords;
  readonly item: CollectionItem;
  readonly value: string;
}

async function commitCollection(commit: CollectionCommit): Promise<void> {
  const { host, words, item, value } = commit;
  const collections = host.collections;
  assert(collections !== undefined, 'A collection text is edited only when the host can write collections');
  if (value === item.value) {
    return;
  }
  const write = { collection: item.collection, id: item.id, file: item.file, fields: item.fields, before: item.value, after: value };
  const ticket = toastTicket();
  await collections.writeField(write);
  requestCanvasTextRefresh();
  reportSaved(host, words, words.saved(['data', ...item.fields].join('.'), item.file), ticket);
}

function reportSaved(host: BoundTextHost, words: BoundTextWords, message: string, ticket: ToastTicket): void {
  const undo = host.undo;
  reportActionToast(message, 'success', undo === undefined ? [] : [{ label: words.undo, run: undo }], {
    binding: { ticket, editsOwn: 1, selection: 'keep' },
  });
}

function withoutRepeats(resolved: readonly Resolved[]): Resolved[] {
  const counts = new Map<string, number>();
  const wordsKey = (entry: Resolved & { readonly outcome: { readonly ok: true; readonly site: BoundTextSite } }) =>
    `${entry.candidate.node.id ?? ''}\u0000${entry.outcome.site.value.trim()}`;
  for (const entry of resolved) {
    if (entry.outcome.ok && entry.suffix !== '' && entry.copy === undefined) {
      const key = wordsKey({ ...entry, outcome: entry.outcome });
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  const kept: Resolved[] = [];
  const reported = new Set<string>();
  for (const entry of resolved) {
    if (!entry.outcome.ok || entry.suffix === '' || entry.copy !== undefined || (counts.get(wordsKey({ ...entry, outcome: entry.outcome })) ?? 0) === 1) {
      kept.push(entry);
      continue;
    }
    const id = entry.candidate.node.id ?? '';
    if (!reported.has(id)) {
      reported.add(id);
      kept.push(refused(entry.candidate, { reason: 'duplicate', file: '', detail: 'Several items print the same words.' }));
    }
  }
  return kept;
}

function sourceEdit(
  document: CanvasTextDocument,
  host: BoundTextHost,
  words: BoundTextWords,
  entry: Resolved,
  site: BoundTextSite,
  uses: ReadonlyMap<string, number>,
): CanvasTextEdit | undefined {
  const { candidate } = entry;
  if (!site.value.trim() || site.value.length > CANVAS_TEXT_LIMIT) {
    return undefined;
  }
  const target = canvasTextTarget(candidate.node, candidate.parent, site.value, 'Edit source', document.pathFor);
  if (target === undefined) {
    return undefined;
  }
  const bound: CanvasBoundText = {
    kind: 'source',
    expression: entry.path,
    file: site.file === document.file ? '' : site.file,
    uses: uses.get(siteKey(site)) ?? 1,
  };
  const editable = site.file === document.file || host.writeModule !== undefined;
  return {
    target: { ...target, key: `${target.key}${entry.suffix}`, ...copyOf(target, entry) },
    bound: editable ? bound : { kind: 'blocked', expression: entry.path, file: site.file, reason: 'unsupported' },
    apply: (value) => commitSource({ document, host, words, site, expression: entry.path, value: canvasTypedText(site.value, value) }),
  };
}

function copyOf(
  target: { readonly parent: string },
  entry: Resolved,
): { readonly copy?: { readonly path: string; readonly index: number; readonly of: number } } {
  return entry.copy === undefined ? {} : { copy: { path: target.parent, ...entry.copy } };
}

function blockedEdit(document: CanvasTextDocument, entry: Resolved, block: BoundTextBlock): CanvasTextEdit | undefined {
  const { candidate } = entry;
  const key = document.pathFor(candidate.node.id ?? '');
  const target = canvasTextTarget(candidate.node, candidate.parent, entry.path, 'Edit source', document.pathFor);
  if (key === undefined || target === undefined || (entry.suffix !== '' && entry.copy === undefined)) {
    return undefined;
  }
  return {
    target: { ...target, key: `${target.key}${entry.suffix}`, value: '', ...copyOf(target, entry) },
    bound: {
      kind: 'blocked',
      expression: entry.path,
      file: block.file,
      reason: block.reason,
      ...(block.line === undefined ? {} : { line: block.line }),
      ...(block.name === undefined ? {} : { name: block.name }),
    },
    apply: () => Promise.reject(new Error(block.detail)),
  };
}

interface Commit {
  readonly document: CanvasTextDocument;
  readonly host: BoundTextHost;
  readonly words: BoundTextWords;
  readonly site: BoundTextSite;
  readonly expression: string;
  readonly value: string;
}

async function commitSource(commit: Commit): Promise<void> {
  const { document, host, words, site, value } = commit;
  if (value === site.value) {
    return;
  }
  const ticket = await writeSource(commit);
  reportSaved(host, words, words.saved(commit.expression, site.file === document.file ? document.file : site.file), ticket);
}

async function writeSource(commit: Commit): Promise<ToastTicket> {
  const { document, host, words, site, value } = commit;
  if (site.file === document.file) {
    const next = rewriteBoundText(document.source, site, value);
    if (next === undefined) {
      throw new Error(words.sourceChanged);
    }
    const ticket = toastTicket();
    await document.apply(next, site.start);
    return ticket;
  }
  const write = host.writeModule;
  assert(write !== undefined, 'A text is edited in another file only when the host can write it');
  const before = await host.readFile(site.file);
  const after = before === undefined ? undefined : rewriteBoundText(before, site, value);
  if (before === undefined || after === undefined) {
    throw new Error(words.sourceChanged);
  }
  const ticket = toastTicket();
  await write({ file: site.file, before, after });
  requestCanvasTextRefresh();
  return ticket;
}

export interface BoundPropText {
  readonly value: string;
  readonly source?: string;
  readonly bound: CanvasBoundText;
  readonly apply: (typed: string) => Promise<void>;
}

export function boundPropReader(
  document: CanvasTextDocument,
  host: BoundTextHost,
  words: BoundTextWords,
): (expression: string) => Promise<BoundPropText | undefined> {
  const environment: BoundTextEnvironment = {
    page: { file: document.file, text: document.source },
    readModule: (fromFile, spec) => host.readModule(fromFile, spec),
  };
  return async (expression) => {
    const path = expression.trim().replace(/^\{\s*([\s\S]*?)\s*\}$/, '$1');
    const outcome = await resolveBoundText(environment, path);
    if (!outcome.ok) {
      return refusedProp(path, outcome.block);
    }
    const { site } = outcome;
    if (!site.value.trim() || site.value.length > CANVAS_TEXT_LIMIT) {
      return undefined;
    }
    if (site.file !== document.file && host.writeModule === undefined) {
      return refusedProp(path, { reason: 'unsupported', file: site.file, detail: 'The host cannot write this file.' });
    }
    return {
      value: site.value,
      source: siteKey(site),
      bound: { kind: 'source', expression: path, file: site.file === document.file ? '' : site.file, uses: 1 },
      apply: (typed) => commitSource({ document, host, words, site, expression: path, value: canvasTypedText(site.value, typed) }),
    };
  };
}

export function boundListCounter(document: CanvasTextDocument, host: BoundTextHost): ListCounter {
  const environment: BoundTextEnvironment = {
    page: { file: document.file, text: document.source },
    readModule: (fromFile, spec) => host.readModule(fromFile, spec),
  };
  return (list) => resolveBoundList(environment, list);
}

function refusedProp(expression: string, block: BoundTextBlock): BoundPropText {
  return {
    value: '',
    bound: {
      kind: 'blocked',
      expression,
      file: block.file,
      reason: block.reason,
      ...(block.line === undefined ? {} : { line: block.line }),
      ...(block.name === undefined ? {} : { name: block.name }),
    },
    apply: () => Promise.reject(new Error(block.detail)),
  };
}
