import { useEffect } from 'react';
import { assert } from '../../../../shared/core/assert';
import type { CollectionSource } from '../../../../shared/properties/cmsSources/collectionSource';
import { useTranslate } from '../../../lib/i18n/useTranslate';
import { reportActionToast, reportErrorToast } from '../../../ui/errorNotices';
import { readOnlyText } from './SourceStatus';

export function useSourceNotices(source: CollectionSource | undefined, key: string): void {
  const translate = useTranslate();
  assert(key.length > 0, 'Source notices are keyed by their collection');
  const failure = source?.access.kind === 'read' && source.access.reason === 'parser-failed' ? source.access.detail : undefined;
  const skipped = source?.skippedRows ?? 0;
  useEffect(() => {
    if (failure !== undefined) {
      reportErrorToast(readOnlyText('parser-failed', failure, translate));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per collection and failure, not per language change
  }, [key, failure]);
  useEffect(() => {
    if (skipped > 0) {
      reportActionToast(translate('cmsSources.skipped', { count: skipped }), 'warning', []);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per collection and count, not per language change
  }, [key, skipped]);
}
