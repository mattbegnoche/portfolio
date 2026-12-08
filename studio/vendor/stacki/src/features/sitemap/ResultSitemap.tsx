import { useMemo } from 'react';
import type { GeneratedResult } from '../../../shared/properties/seo/seoGenerated';
import { useTranslate } from '../../lib/i18n/useTranslate';
import type { RowNames } from './PageRows';
import type { SitemapContext } from './sitemapChanges';
import { withFacts } from './sitemapFacts';
import { SitemapPages } from './SitemapPages';
import { useSitemapHiding } from './useSitemapHiding';
import { comparedItems, resultItems } from './sitemapRows';

export function ResultSitemap({ context, result, names }: { readonly context: SitemapContext; readonly result: GeneratedResult; readonly names: RowNames }) {
  const translate = useTranslate();
  const { state, pages, host } = context;
  const compare = state.view.kind === 'integration';
  const items = useMemo(() => {
    const listed = resultItems(result).items;
    return withFacts(compare ? comparedItems(translate, { items: listed, pages: state.pages, site: state.site }) : listed, pages.facts);
  }, [translate, result, compare, state.pages, state.site, pages.facts]);
  const view = state.view.kind === 'integration' ? state.view : undefined;
  const hiding = useSitemapHiding(context, { view, items });
  return (
    <div className="seo-generated-view" data-seo-generated-view>
      <SitemapPages
        items={items}
        base={state.base}
        choose={undefined}
        hide={hiding.tool}
        facts={pages.facts}
        openPage={pages.open}
        project={host.project}
        names={names}
      />
      {hiding.dialog}
    </div>
  );
}
