import { assert } from '../../../../../shared/core/assert';
import type { Translator } from '../../../../lib/i18n/localeContext';
import { useFormat, useTranslate } from '../../../../lib/i18n/useTranslate';
import TipAnchor from '../../../../ui/TipAnchor';
import { relativeTime } from '../../remoteTime';
import type { RefreshTarget } from '../sourceRefresh';
import { SourceRefreshButton, refreshTooltip } from '../SourceRefreshButton';
import { useSourceRefresh } from '../useSourceRefresh';
import { WebSourceMenu, webSourceUnavailable, type WebSourceActions } from './WebSourceMenu';
import './webSource.css';

export function WebSourceTools(props: { readonly refresh: RefreshTarget; readonly actions: WebSourceActions }) {
  const translate = useTranslate();
  const format = useFormat();
  const control = useSourceRefresh(props.refresh);
  const { web } = props.refresh;
  assert(props.refresh.kind === props.actions.kind, 'A web source draws its own kind’s controls');
  const unavailable = webSourceUnavailable(props.actions);
  const timeOf = (iso: string) => relativeTime(iso, Date.now(), { translate, format });
  return (
    <>
      {control.state.kind === 'stale' && (
        <TipAnchor text={staleText(control.state.fetchedAtMs, translate, timeOf)} className="cms-web-stale-tag">
          {translate('cmsSources.web.staleTag')}
        </TipAnchor>
      )}
      <SourceRefreshButton kind={props.refresh.kind} control={control} unavailable={unavailable === undefined ? undefined : translate(unavailable)} />
      {web !== undefined && <WebSourceMenu projectPath={props.refresh.projectPath} collection={props.refresh.collection} web={web} actions={props.actions} />}
    </>
  );
}

export function staleText(fetchedAtMs: number | undefined, translate: Translator, timeOf: (iso: string) => string): string {
  const text = refreshTooltip('rss-feed', { kind: 'stale', fetchedAtMs }, translate, timeOf);
  assert(text.length > 0, 'A stale tag explains itself');
  return text;
}
