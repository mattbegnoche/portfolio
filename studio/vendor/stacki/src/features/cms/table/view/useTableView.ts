import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { assert } from '../../../../../shared/core/assert';
import { err, ok } from '../../../../../shared/core/result';
import { CMS_VIEWS_LIMITS, plainView, type CmsView, type CmsViewsFile } from '../../../../../shared/properties/cmsViews';
import { useTranslate } from '../../../../lib/i18n/useTranslate';
import { reportErrorToast } from '../../../../ui/errorNotices';
import type { TableColumn } from '../tableTypes';
import { cmsViewsStore, type ViewsState } from './cmsViewsStore';
import { fitView, freshId, sameView } from './viewModel';

export const DEFAULT_VIEW_ID = 'grid';
const DRAFTS_MAX = 64;
const drafts = new Map<string, CmsView>();
const toldDropped = new Set<string>();

export interface TableViewState {
  readonly view: CmsView;
  readonly views: readonly CmsView[];
  readonly dirty: boolean;
  readonly blocked: string | undefined;
  readonly loading: boolean;
  readonly change: (update: (view: CmsView) => CmsView) => void;
  readonly save: () => void;
  readonly revert: () => void;
  readonly select: (id: string) => void;
  readonly add: (name: string) => void;
  readonly duplicate: (id: string, name: string) => void;
  readonly rename: (id: string, name: string) => void;
  readonly remove: (id: string) => void;
  readonly folded: ReadonlySet<string>;
  readonly toggleFold: (label: string) => void;
}

export function useTableView(projectPath: string, viewKey: string, columns: readonly TableColumn[]): TableViewState {
  const translate = useTranslate();
  const store = useMemo(() => cmsViewsStore(projectPath), [projectPath]);
  useEffect(() => store.retain(), [store]);
  const state = useSyncExternalStore(store.subscribe, store.getState, store.getState);
  const defaultName = translate('cmsGrid.view.defaultName');
  const views = useMemo(() => viewsOf(state, viewKey, defaultName), [state, viewKey, defaultName]);
  const [chosen, setChosen] = useState(() => readChosen(projectPath, viewKey));
  const [, setVersion] = useState(0);
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set());
  const saved = views.find((view) => view.id === chosen) ?? views[0];
  assert(saved !== undefined, 'useTableView: a collection always has a view');
  const draftKey = `${projectPath}\u0000${viewKey}\u0000${saved.id}`;
  const working = drafts.get(draftKey) ?? saved;
  const keys = useMemo(() => new Set(columns.map((column) => column.key)), [columns]);
  const titleKey = columns[0]?.key ?? '';
  const fitted = useMemo(() => fitView(working, keys, titleKey), [working, keys, titleKey]);
  useDroppedToast(`${draftKey}\u0000${fitted.dropped.join(',')}`, fitted.dropped.length, { ready: state.kind === 'ready' });
  const redraw = useCallback(() => setVersion((value) => value + 1), []);
  const update = (change: (file: CmsViewsFile) => CmsViewsFile | string, onSaved?: () => void) => {
    void store
      .update((file) => {
        const next = change(file);
        return typeof next === 'string' ? err({ code: 'cms-views-limit', message: next }) : ok(next);
      })
      .then((result) => {
        if (result.ok) {
          onSaved?.();
        } else {
          reportErrorToast(translate('cmsGrid.view.saveFailed', { reason: result.error.message }));
        }
      });
  };
  const putViews = (file: CmsViewsFile, next: readonly CmsView[]): CmsViewsFile | string => {
    if (next.length > CMS_VIEWS_LIMITS.viewsMax) {
      return translate('cmsGrid.view.tooMany', { count: CMS_VIEWS_LIMITS.viewsMax });
    }
    return { ...file, collections: { ...file.collections, [viewKey]: { views: next } } };
  };
  const savedViews = (file: CmsViewsFile) => viewsOf({ kind: 'ready', file, source: undefined }, viewKey, defaultName);
  const choose = (id: string) => {
    setChosen(id);
    writeChosen(projectPath, viewKey, id);
  };
  return {
    view: fitted.view,
    views,
    dirty: !sameView(working, saved),
    blocked: state.kind === 'blocked' ? state.message : undefined,
    loading: state.kind === 'loading',
    change: (edit) => {
      keepDraft(draftKey, edit(working));
      redraw();
    },
    save: () => {
      const view = working;
      update(
        (file) => {
          const current = savedViews(file);
          const exists = current.some((entry) => entry.id === view.id);
          return putViews(file, exists ? current.map((entry) => (entry.id === view.id ? view : entry)) : [...current, view]);
        },
        () => {
          if (drafts.get(draftKey) === view) {
            drafts.delete(draftKey);
          }
          redraw();
        },
      );
    },
    revert: () => {
      drafts.delete(draftKey);
      redraw();
    },
    select: choose,
    add: (name) => {
      const id = freshId(
        'v',
        views.map((view) => view.id),
      );
      update((file) => putViews(file, [...savedViews(file), plainView(id, name)]));
      choose(id);
    },
    duplicate: (id, name) => {
      const source = id === saved.id ? working : views.find((view) => view.id === id);
      if (source === undefined) {
        return;
      }
      const copy = {
        ...source,
        id: freshId(
          'v',
          views.map((view) => view.id),
        ),
        name,
      };
      update((file) => putViews(file, [...savedViews(file), copy]));
      choose(copy.id);
    },
    rename: (id, name) => {
      update((file) =>
        putViews(
          file,
          savedViews(file).map((view) => (view.id === id ? { ...view, name } : view)),
        ),
      );
      const draft = drafts.get(`${projectPath}\u0000${viewKey}\u0000${id}`);
      if (draft !== undefined) {
        keepDraft(`${projectPath}\u0000${viewKey}\u0000${id}`, { ...draft, name });
      }
    },
    remove: (id) => {
      update((file) =>
        putViews(
          file,
          savedViews(file).filter((view) => view.id !== id),
        ),
      );
      drafts.delete(`${projectPath}\u0000${viewKey}\u0000${id}`);
      if (id === saved.id) {
        const next = views.find((view) => view.id !== id);
        choose(next?.id ?? DEFAULT_VIEW_ID);
      }
    },
    folded,
    toggleFold: (label) =>
      setFolded((previous) => {
        const next = new Set(previous);
        if (!next.delete(label)) {
          next.add(label);
        }
        return next;
      }),
  };
}

export function viewsOf(state: ViewsState, viewKey: string, defaultName: string): readonly CmsView[] {
  const saved = state.kind === 'ready' ? (state.file.collections[viewKey]?.views ?? []) : [];
  return saved.length > 0 ? saved : [plainView(DEFAULT_VIEW_ID, defaultName)];
}

function keepDraft(key: string, view: CmsView): void {
  drafts.delete(key);
  drafts.set(key, view);
  for (const oldest of drafts.keys()) {
    if (drafts.size <= DRAFTS_MAX) {
      break;
    }
    drafts.delete(oldest);
  }
  assert(drafts.size <= DRAFTS_MAX, 'keepDraft: drafts are bounded');
}

function useDroppedToast(key: string, count: number, file: { readonly ready: boolean }): void {
  const translate = useTranslate();
  useEffect(() => {
    if (!file.ready || count === 0 || toldDropped.has(key)) {
      return;
    }
    toldDropped.add(key);
    reportErrorToast(translate('cmsGrid.view.fieldsGone', { count }));
  }, [key, count, file.ready, translate]);
}

function chosenKey(projectPath: string, viewKey: string): string {
  return `stacki:cms-table-view:${projectPath}:${viewKey}`;
}

function readChosen(projectPath: string, viewKey: string): string {
  try {
    return localStorage.getItem(chosenKey(projectPath, viewKey)) ?? DEFAULT_VIEW_ID;
  } catch {
    return DEFAULT_VIEW_ID;
  }
}

function writeChosen(projectPath: string, viewKey: string, id: string): void {
  try {
    localStorage.setItem(chosenKey(projectPath, viewKey), id);
  } catch {
  }
}
