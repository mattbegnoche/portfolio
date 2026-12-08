import type { MessageKey } from '../i18n/messageRef';
import type { SiteFieldId } from '../siteSettings/siteSettingsContract';
import type { ConfigGroupId } from './configGroups';
import type { ConfigLiteral, OptionType } from './optionTypes';
import type { TextFormat } from './textFormats';

export const READ_ONLY_REASONS = ['ownRow', 'packages', 'redirects', 'project', 'secrets'] as const;
export type ReadOnlyReason = (typeof READ_ONLY_REASONS)[number];

export interface CuratedOption {
  readonly path: string;
  readonly group: ConfigGroupId;
  readonly label: MessageKey;
  readonly help: MessageKey;
  readonly synonyms?: readonly string[];
  readonly type?: OptionType;
  readonly format?: TextFormat;
  readonly keyFormat?: TextFormat;
  readonly siteField?: SiteFieldId;
  readonly suggestions?: readonly string[];
  readonly readOnly?: ReadOnlyReason;
  readonly choiceLabels?: Readonly<Record<string, MessageKey>>;
  readonly choiceDescriptions?: Readonly<Record<string, MessageKey>>;
  readonly fallback?: ConfigLiteral;
  readonly fallbackWords?: MessageKey;
  readonly example?: string;
}

export const BOOLEAN_CHOICE_LABELS: Readonly<Record<string, MessageKey>> = {
  true: 'config.choice.on',
  false: 'config.choice.off',
};
