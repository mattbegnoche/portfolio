import type { ReactNode } from 'react';
import { NO_GENERATED, type GeneratedReply, type GeneratedResult } from '../../../shared/properties/seo/seoGenerated';
import { useTranslate } from '../../lib/i18n/useTranslate';
import type { SeoHost } from '../../lib/seoHost';
import { CodeBlock } from '../CodeBlock';
import { EmptyState } from '../EmptyState';
import InfoHint from '../InfoHint';
import { Skeleton, SkeletonRows } from '../Skeleton';
import { effectiveChoice, rawText, resultOf, type ResultChoice } from './generatedChoice';
import type { GeneratedView } from './useGenerated';

export interface GeneratedBodyProps {
  readonly host: SeoHost;
  readonly target: 'robots' | 'sitemap';
  readonly generated: GeneratedView;
  readonly code: boolean;
  readonly choice: ResultChoice | undefined;
  readonly icon: ReactNode;
  readonly render: (result: GeneratedResult, reply: GeneratedReply) => ReactNode;
  readonly preview?: { readonly render: (reply: GeneratedReply) => ReactNode } | undefined;
}

export function GeneratedSkeleton() {
  return (
    <div className="seo-generated-skeleton" aria-hidden="true" data-seo-skeleton>
      <SkeletonRows count={5} row={(width) => <Skeleton width={`${width}%`} height="28px" />} />
    </div>
  );
}

function NothingYet({ host, reply, icon }: { readonly host: SeoHost; readonly reply: GeneratedReply; readonly icon: ReactNode }) {
  const translate = useTranslate();
  const start = host.preview?.start;
  const canStart = reply.served && !reply.running && start !== undefined;
  return (
    <div data-seo-nothing>
      <EmptyState
        icon={icon}
        title={translate('seo.generated.nothing')}
        action={
          canStart ? (
            <button type="button" className="primary" data-seo-start onClick={start}>
              {translate('seo.generated.start')}
            </button>
          ) : (
            <span className="seo-muted seo-nothing-why">
              <InfoHint text={translate(host.preview === undefined ? 'seo.generated.nothingStudio' : 'seo.generated.nothingHelp')} />
            </span>
          )
        }
      />
    </div>
  );
}

export function GeneratedBody(props: GeneratedBodyProps) {
  const { host, target, generated, code, icon, render, preview } = props;
  if (generated.load.kind === 'loading') {
    return preview === undefined ? <GeneratedSkeleton /> : preview.render(NO_GENERATED);
  }
  const reply = generated.load.reply;
  const choice = effectiveChoice(reply, { preview: preview !== undefined }, props.choice);
  const shown = resultOf(reply, choice);
  const canBuild = reply.buildable && generated.build !== undefined;
  if (shown === undefined) {
    if (choice === 'preview' && preview !== undefined) {
      return preview.render(reply);
    }
    if (generated.building) {
      return <GeneratedSkeleton />;
    }
    return canBuild ? undefined : <NothingYet host={host} reply={reply} icon={icon} />;
  }
  if (code) {
    return (
      <CodeBlock
        text={rawText(shown)}
        language={target === 'robots' ? 'robots' : 'html'}
        className="seo-preview seo-generated-text"
        label={shown.files[0]?.path ?? ''}
      />
    );
  }
  return render(shown, reply);
}
