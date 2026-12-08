import { assert } from '../../../shared/core/assert';
import HelpTip from '../../ui/HelpTip';

export function SitemapHelp({ text, topic }: { readonly text: string; readonly topic: string }) {
  assert(text.length > 0, 'SitemapHelp: the explanation is not empty');
  assert(topic.length > 0, 'SitemapHelp: the idea is named');
  return (
    <span className="sitemap-help" data-sitemap-help={topic}>
      <HelpTip text={text} />
    </span>
  );
}
