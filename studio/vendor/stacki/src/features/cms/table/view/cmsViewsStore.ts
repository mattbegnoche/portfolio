import { assert } from '../../../../../shared/core/assert';
import { err, ok, type AppError, type Result } from '../../../../../shared/core/result';
import { EMPTY_CMS_VIEWS, serializeCmsViews, type CmsViewsFile } from '../../../../../shared/properties/cmsViews';
import { parseCmsViewsSource } from '../../../../../shared/properties/cmsViewsParse';
import { readMetadata, writeMetadata } from '../../../../ipc/projectMetadataBridge';
import { onWindowReturn } from '../../../../lib/windowReturn';

export type ViewsState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'ready'; readonly file: CmsViewsFile; readonly source: string | undefined }
  | { readonly kind: 'blocked'; readonly message: string };

export interface ViewsStorage {
  readonly read: () => Promise<{ readonly source?: string }>;
  readonly write: (write: { readonly source: string; readonly base?: string }) => Promise<{ readonly source?: string }>;
}

export type ViewsChange = (file: CmsViewsFile) => Result<CmsViewsFile>;

const STORES_MAX = 8;
const LOADING: ViewsState = { kind: 'loading' };

export class CmsViewsStore {
  private current: ViewsState = LOADING;
  private readonly listeners = new Set<() => void>();
  private chain: Promise<unknown> = Promise.resolve();
  private retainers = 0;
  private stopWatching: (() => void) | undefined;

  constructor(private readonly storage: ViewsStorage) {}

  getState = (): ViewsState => this.current;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  isRetained(): boolean {
    return this.retainers > 0;
  }

  retain(): () => void {
    this.retainers += 1;
    if (this.retainers === 1) {
      this.stopWatching = onWindowReturn(() => void this.load());
    }
    void this.load();
    let released = false;
    return () => {
      if (released) {
        return;
      }
      released = true;
      this.retainers -= 1;
      assert(this.retainers >= 0, 'CmsViewsStore: more releases than retains');
      if (this.retainers === 0) {
        this.stopWatching?.();
        this.stopWatching = undefined;
      }
    };
  }

  load(): Promise<void> {
    return this.enqueue(() => this.refresh()).then(() => undefined);
  }

  update(change: ViewsChange): Promise<Result<void>> {
    return this.enqueue(async () => {
      const first = await this.attempt(change);
      if (first.ok || first.error.code !== 'cms-views-write') {
        return first;
      }
      return this.attempt(change);
    });
  }

  private async attempt(change: ViewsChange): Promise<Result<void>> {
    const read = await this.refresh();
    if (!read.ok) {
      return read;
    }
    const next = change(read.value.file);
    if (!next.ok) {
      return next;
    }
    const text = serializeCmsViews(next.value);
    if (text === read.value.source) {
      return ok(undefined);
    }
    this.publish({ kind: 'ready', file: next.value, source: read.value.source });
    try {
      const saved = await this.storage.write({ source: text, ...(read.value.source === undefined ? {} : { base: read.value.source }) });
      assert(saved.source === text, 'CmsViewsStore.write: the file holds what was written');
      this.publish({ kind: 'ready', file: next.value, source: text });
      return ok(undefined);
    } catch (error: unknown) {
      if (error instanceof Error && error.name === 'AssertionError') {
        throw error;
      }
      this.publish(read.value);
      return err({ code: 'cms-views-write', message: error instanceof Error ? error.message : String(error) });
    }
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.chain.then(task, task);
    this.chain = run.catch(() => undefined);
    return run;
  }

  private publish(next: ViewsState): void {
    const before = this.current;
    if (before.kind === 'ready' && next.kind === 'ready' && before.source === next.source && before.file === next.file) {
      return;
    }
    if (before.kind === 'blocked' && next.kind === 'blocked' && before.message === next.message) {
      return;
    }
    this.current = next;
    for (const listener of [...this.listeners]) {
      listener();
    }
  }

  private async refresh(): Promise<Result<Extract<ViewsState, { kind: 'ready' }>, AppError>> {
    let source: string | undefined;
    try {
      source = (await this.storage.read()).source;
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      this.publish({ kind: 'blocked', message });
      return err({ code: 'cms-views-unreadable', message });
    }
    const before = this.current;
    if (before.kind === 'ready' && before.source === source && source !== undefined) {
      return ok(before);
    }
    const parsed = parseCmsViewsSource(source);
    if (!parsed.ok) {
      this.publish({ kind: 'blocked', message: parsed.error.message });
      return parsed;
    }
    const ready = { kind: 'ready', file: parsed.value, source } as const;
    this.publish(ready);
    return ok(ready);
  }
}

const stores = new Map<string, CmsViewsStore>();

function projectStorage(projectPath: string): ViewsStorage {
  return {
    read: () => readMetadata(projectPath, 'cmsViews'),
    write: ({ source, base }) => writeMetadata(projectPath, { kind: 'cmsViews', source, ...(base === undefined ? {} : { base }) }),
  };
}

export function cmsViewsStore(projectPath: string, storage?: ViewsStorage): CmsViewsStore {
  assert(projectPath.length > 0, 'cmsViewsStore: a project is open');
  const kept = stores.get(projectPath);
  if (kept !== undefined && storage === undefined) {
    stores.delete(projectPath);
    stores.set(projectPath, kept);
    return kept;
  }
  const made = new CmsViewsStore(storage ?? projectStorage(projectPath));
  stores.set(projectPath, made);
  for (const [key, store] of stores) {
    if (stores.size <= STORES_MAX) {
      break;
    }
    if (key !== projectPath && !store.isRetained()) {
      stores.delete(key);
    }
  }
  assert(stores.has(projectPath), 'cmsViewsStore: the store asked for is kept');
  return made;
}

export { EMPTY_CMS_VIEWS };
