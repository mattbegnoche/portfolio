import { robotsPath } from '../../../shared/properties/seo/seoValues';
import { useTranslate } from '../../lib/i18n/useTranslate';
import { SeoCommitField } from '../../ui/seo/SeoAddField';
import { SitePathPicker, sitePathShown, type SitePathShown } from '../../ui/SitePathPicker';
import type { PathChoice } from './robotsModel';

export { CUSTOM_PATH } from '../../ui/SitePathPicker';

export function rulePathShown(path: string, choices: readonly PathChoice[]): SitePathShown {
  return sitePathShown(path, choices, { site: true });
}

export function RulePathPicker(props: {
  readonly path: string;
  readonly choices: readonly PathChoice[];
  readonly disabled: boolean;
  readonly onCommit: (path: string) => void;
}) {
  const translate = useTranslate();
  return (
    <SitePathPicker
      path={props.path}
      choices={props.choices}
      words={{
        label: translate('seo.robots.rule.path'),
        search: translate('seo.robots.rule.search'),
        folderAll: translate('seo.robots.rule.folderAll'),
        site: translate('seo.robots.pattern.site'),
        placeholder: undefined,
      }}
      disabled={props.disabled}
      invalid={false}
      custom={{
        label: translate('seo.robots.rule.custom'),
        field: (
          <SeoCommitField
            label={translate('seo.robots.rule.path')}
            value={props.path}
            placeholder="/*.pdf$"
            invalid={translate('seo.input.path')}
            parse={robotsPath}
            disabled={props.disabled}
            onCommit={props.onCommit}
          />
        ),
      }}
      onChoose={props.onCommit}
    />
  );
}
