import type { GeneratedReply, GeneratedResult } from '../../../shared/properties/seo/seoGenerated';
import type { Formatters } from '../../../shared/core/i18n/format';
import type { Translator } from '../../lib/i18n/localeContext';
import { assert } from '../../../shared/core/assert';

export type ResultChoice = 'result' | 'preview' | 'last-build';

export function choicesOf(reply: GeneratedReply, editor: { readonly preview: boolean }): readonly ResultChoice[] {
  const choices: ResultChoice[] = [];
  if (reply.result !== undefined) {
    choices.push('result');
  }
  if (editor.preview) {
    choices.push('preview');
  }
  if (reply.lastBuild !== undefined) {
    choices.push('last-build');
  }
  return choices;
}

export function effectiveChoice(reply: GeneratedReply, editor: { readonly preview: boolean }, picked: ResultChoice | undefined): ResultChoice | undefined {
  const choices = choicesOf(reply, editor);
  return picked !== undefined && choices.includes(picked) ? picked : choices[0];
}

export function resultOf(reply: GeneratedReply, choice: ResultChoice | undefined): GeneratedResult | undefined {
  switch (choice) {
    case 'result':
      return reply.result;
    case 'last-build':
      return reply.lastBuild;
    case 'preview':
    case undefined:
      return undefined;
    default: {
      const exhaustive: never = choice;
      return exhaustive;
    }
  }
}

export type OriginKind = 'live' | 'preview' | 'approximate' | 'built' | 'last-build';

export interface OriginTag {
  readonly kind: OriginKind;
  readonly label: string;
  readonly tip: string;
  readonly tone: 'plain' | 'warn';
}

const JUST_NOW_MS = 60_000;

export function originTag(
  translate: Translator,
  format: Pick<Formatters, 'formatRelativeTime'>,
  result: GeneratedResult,
  target: 'robots' | 'sitemap',
  nowMs: number,
): OriginTag {
  assert(Number.isFinite(nowMs), 'originTag: now is a time');
  if (result.accuracy === 'approximate') {
    return { kind: 'approximate', label: translate('seo.generated.approximate'), tip: translate('seo.generated.approximateHelp'), tone: 'warn' };
  }
  switch (result.origin) {
    case 'served':
      return { kind: 'live', label: translate('seo.generated.live'), tip: translate('seo.generated.liveHelp'), tone: 'plain' };
    case 'preview':
      return {
        kind: 'preview',
        label: translate('seo.generated.preview'),
        tip: translate(target === 'sitemap' ? 'seo.generated.previewHelp' : 'seo.generated.previewSettingsHelp'),
        tone: 'plain',
      };
    case 'built': {
      const madeAtMs = result.madeAtMs;
      const label =
        madeAtMs === undefined || nowMs - madeAtMs < JUST_NOW_MS
          ? translate('seo.generated.builtJustNow')
          : translate('seo.generated.builtAge', { age: format.formatRelativeTime(madeAtMs, nowMs) });
      return { kind: 'built', label, tip: translate('seo.generated.builtHelp'), tone: 'plain' };
    }
    case 'last-build': {
      const age = result.madeAtMs === undefined ? undefined : format.formatRelativeTime(result.madeAtMs, nowMs);
      return {
        kind: 'last-build',
        label: age === undefined ? translate('seo.generated.lastBuild') : translate('seo.generated.lastBuildAge', { age }),
        tip: translate('seo.generated.lastBuildHelp'),
        tone: 'plain',
      };
    }
    default: {
      const exhaustive: never = result.origin;
      return exhaustive;
    }
  }
}

export function rawText(result: GeneratedResult): string {
  const [only] = result.files;
  if (result.files.length === 1 && only !== undefined) {
    return only.text;
  }
  return result.files.map((file) => `<!-- ${file.path} -->\n${file.text}`).join('\n\n');
}
