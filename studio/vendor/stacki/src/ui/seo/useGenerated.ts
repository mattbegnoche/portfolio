import { useCallback, useEffect, useRef, useState } from 'react';
import { assert } from '../../../shared/core/assert';
import type { SeoTarget } from '../../../shared/properties/seo/seoContract';
import type { GeneratedProblem, GeneratedReply, GeneratedResult } from '../../../shared/properties/seo/seoGenerated';
import type { MessageKey } from '../../lib/i18n/localeContext';
import { useTranslate } from '../../lib/i18n/useTranslate';
import type { SeoHost } from '../../lib/seoHost';
import { dismissErrorToast, reportActionToast, reportErrorToast } from '../errorNotices';

const CACHE_MAX = 16;

interface KeptBuild {
  readonly result: GeneratedResult;
  readonly fingerprint: string;
}

interface Remembered {
  readonly reply: GeneratedReply;
  readonly built: KeptBuild | undefined;
}

const remembered = new Map<string, Remembered>();

function remember(key: string, entry: Remembered): void {
  remembered.delete(key);
  remembered.set(key, entry);
  for (const oldest of remembered.keys()) {
    if (remembered.size <= CACHE_MAX) {
      break;
    }
    remembered.delete(oldest);
  }
}

export const GENERATED_PROBLEM_KEYS: Readonly<Record<GeneratedProblem, MessageKey | undefined>> = {
  stopped: undefined,
  cancelled: undefined,
  unreachable: 'seo.generated.problem.unreachable',
  'not-served': 'seo.generated.problem.notServed',
  'too-large': 'seo.generated.problem.tooLarge',
  slow: 'seo.generated.problem.slow',
  unreadable: 'seo.generated.problem.unreadable',
  'build-failed': 'seo.generated.problem.buildFailed',
  'build-slow': 'seo.generated.problem.buildSlow',
  'not-built': 'seo.generated.problem.notBuilt',
  busy: 'seo.error.busy',
};

export type GeneratedLoad = { readonly kind: 'loading' } | { readonly kind: 'ready'; readonly reply: GeneratedReply };

export type BuildFreshness = 'current' | 'stale';

export interface GeneratedView {
  readonly load: GeneratedLoad;
  readonly refreshing: boolean;
  readonly building: boolean;
  readonly built: BuildFreshness | undefined;
  readonly refresh: () => void;
  readonly build: (() => void) | undefined;
  readonly failure: string | undefined;
}

export function withKeptBuild(reply: GeneratedReply, built: GeneratedResult | undefined): GeneratedReply {
  if (built === undefined) {
    return reply;
  }
  assert(built.origin === 'built', 'Only a build made here is kept');
  if (reply.result?.origin === 'served') {
    return reply;
  }
  return { ...reply, result: built };
}

export function stampedBuild(result: GeneratedResult, nowMs: number): GeneratedResult {
  assert(result.origin === 'built', 'Only a build is stamped');
  assert(Number.isFinite(nowMs), 'A stamp is a time');
  return result.madeAtMs === undefined ? { ...result, madeAtMs: nowMs } : result;
}

export function useGenerated(host: SeoHost, target: SeoTarget, options: { readonly madeByCode: boolean; readonly fingerprint: string }): GeneratedView {
  const enabled = options.madeByCode;
  const translate = useTranslate();
  const key = `${host.project}\0${target}`;
  const [load, setLoad] = useState<GeneratedLoad>(() => {
    const cached = remembered.get(key);
    return cached === undefined ? { kind: 'loading' } : { kind: 'ready', reply: cached.reply };
  });
  const [kept, setKept] = useState<KeptBuild | undefined>(() => remembered.get(key)?.built);
  const keptRef = useRef(kept);
  keptRef.current = kept;
  const fingerprintRef = useRef(options.fingerprint);
  fingerprintRef.current = options.fingerprint;
  const [refreshing, setRefreshing] = useState(false);
  const [building, setBuilding] = useState(false);
  const [buildFailure, setFailure] = useState<string | undefined>(undefined);
  const ticket = useRef(0);
  const hostRef = useRef(host);
  hostRef.current = host;
  const translateRef = useRef(translate);
  translateRef.current = translate;

  const said = useRef<GeneratedProblem | undefined>(undefined);
  const settle = useCallback(
    (answer: GeneratedReply, asked: 'read' | 'build', builtFrom: string | undefined): void => {
      const landed = asked === 'build' && answer.result?.origin === 'built' && builtFrom !== undefined;
      const built = landed ? { result: stampedBuild(answer.result, Date.now()), fingerprint: builtFrom } : keptRef.current;
      const reply = withKeptBuild(answer, built?.result);
      remember(key, { reply, built });
      keptRef.current = built;
      setKept(built);
      setLoad({ kind: 'ready', reply });
      const problem = answer.problem;
      const words = problem === undefined ? undefined : GENERATED_PROBLEM_KEYS[problem];
      const fresh = asked === 'build' || problem !== said.current;
      said.current = problem;
      if (asked === 'build') {
        setFailure(words === undefined || landed ? undefined : translateRef.current(words));
      }
      if (words !== undefined && fresh) {
        reportErrorToast(translateRef.current(words));
      }
    },
    [key],
  );

  const refresh = useCallback((): void => {
    ticket.current += 1;
    const mine = ticket.current;
    setRefreshing(true);
    hostRef.current.generated({ target }).then(
      (reply) => {
        if (mine === ticket.current) {
          setRefreshing(false);
          settle(reply, 'read', undefined);
        }
      },
      (failure: unknown) => {
        console.warn('Reading what code makes failed.', failure);
        if (mine === ticket.current) {
          setRefreshing(false);
          reportErrorToast(translateRef.current('seo.generated.problem.unreachable'));
          setLoad((current) => (current.kind === 'loading' ? { kind: 'ready', reply: { ...EMPTY_REPLY } } : current));
        }
      },
    );
  }, [target, settle]);

  const previewKey = host.preview?.key;
  useEffect(() => {
    if (!enabled) {
      return undefined;
    }
    refresh();
    const stop = hostRef.current.watch(refresh);
    return () => {
      ticket.current += 1;
      stop();
    };
  }, [enabled, refresh, previewKey]);

  const runBuild = useCallback((): void => {
    const start = hostRef.current.build;
    if (start === undefined || building) {
      return;
    }
    ticket.current += 1;
    const mine = ticket.current;
    const builtFrom = fingerprintRef.current;
    setBuilding(true);
    const cancel = hostRef.current.cancelBuild;
    const toast = reportActionToast(
      translateRef.current('seo.generated.building'),
      'info',
      cancel === undefined ? [] : [{ label: translateRef.current('seo.cancel'), run: () => void cancel() }],
    );
    start({ target })
      .then(
        (reply) => {
          if (mine === ticket.current) {
            settle(reply, 'build', builtFrom);
          }
        },
        (failure: unknown) => {
          console.warn('The build could not run.', failure);
          const words = translateRef.current('seo.generated.problem.buildFailed');
          setFailure(failure instanceof Error && failure.message !== '' ? `${words} ${failure.message}` : words);
          reportErrorToast(words);
        },
      )
      .finally(() => {
        setBuilding(false);
        if (toast !== undefined) {
          dismissErrorToast(toast);
        }
      });
  }, [building, settle, target]);

  const built: BuildFreshness | undefined = kept === undefined ? undefined : kept.fingerprint === options.fingerprint ? 'current' : 'stale';
  return { load, refreshing, building, built, refresh, build: host.build === undefined ? undefined : runBuild, failure: buildFailure };
}

const EMPTY_REPLY: GeneratedReply = {
  result: undefined,
  problem: undefined,
  lastBuild: undefined,
  served: false,
  running: false,
  buildable: false,
  routes: [],
  noindex: [],
};
