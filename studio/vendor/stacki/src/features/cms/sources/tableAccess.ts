import { assert } from '../../../../shared/core/assert';
import type { CollectionSource } from '../../../../shared/properties/cmsSources/collectionSource';
import type { Translator } from '../../../lib/i18n/localeContext';
import type { TableAccess } from '../table/tableTypes';
import { readOnlyText } from './SourceStatus';

export function tableAccessOf(
  source: CollectionSource | undefined,
  where: { readonly projectPath: string; readonly collection: string },
  translate: Translator,
): TableAccess {
  if (source === undefined || source.access.kind === 'edit') {
    return { kind: 'edit' };
  }
  assert(where.collection.length > 0, 'A read-only table names its collection');
  const access = source.access;
  const detail = access.reason === 'parser-failed' ? access.detail : '';
  return {
    kind: 'read',
    reason: readOnlyText(access.reason, detail, translate),
    errored: access.reason === 'parser-failed',
    refresh: { projectPath: where.projectPath, collection: where.collection, kind: source.kind, web: source.web },
    ...(source.kind === 'rss-feed' ? { items: 'view' as const } : {}),
  };
}
