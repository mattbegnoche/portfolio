import { digest, list, record } from '../../core/boundary';
import type { Digest } from '../../core/brand';
import type { Result } from '../../core/result';
import type { ChangePreview } from '../siteSettings/changePreview';
import {
  SITE_ERROR_CODES,
  type EnvNames,
  type ReadOnlySetting,
  type SiteBlock,
  type SiteImpact,
  type SiteIntegration,
} from '../siteSettings/siteSettingsContract';
import type { EnvSchema, ValidateSecrets } from '../envSchema';
import { parseConfigOptionId, parseOptionValue } from './configCatalog';
import { CONFIG_OPTIONS_LIMITS } from './configOptionsLimits';
import type { ConfigLiteral } from './optionTypes';

export {
  parseSiteRevertRequest as parseConfigRevertRequest,
  parseSiteSaveRequest as parseConfigSaveRequest,
  type SiteRevertRequest as ConfigRevertRequest,
  type SiteSaveRequest as ConfigSaveRequest,
  type SiteSource as ConfigSource,
} from '../siteSettings/siteSettingsContract';

export type OptionView =
  | { readonly id: string; readonly state: 'unset' }
  | { readonly id: string; readonly state: 'value'; readonly value: ConfigLiteral; readonly code: string }
  | { readonly id: string; readonly state: 'code'; readonly code: string }
  | { readonly id: string; readonly state: 'unsupported'; readonly code: string };

export type PluginList =
  { readonly kind: 'none' } | { readonly kind: 'code'; readonly code: string } | { readonly kind: 'list'; readonly names: readonly string[] };

export interface ConfigOptionsState {
  readonly revision: Digest;
  readonly configFile: string | undefined;
  readonly block: SiteBlock | undefined;
  readonly astroVersion: string | undefined;
  readonly options: readonly OptionView[];
  readonly integrations: readonly SiteIntegration[];
  readonly integrationsByCode: boolean;
  readonly output: ReadOnlySetting;
  readonly adapter: ReadOnlySetting;
  readonly plugins: PluginList;
  readonly envNames: EnvNames;
  readonly envSchema: EnvSchema;
  readonly validateSecrets: ValidateSecrets;
}

export const CONFIG_ERROR_CODES = [...SITE_ERROR_CODES, 'read-only', 'newer-astro'] as const;
export type ConfigErrorCode = (typeof CONFIG_ERROR_CODES)[number];

export interface ConfigError {
  readonly code: ConfigErrorCode;
}

export type ConfigResult<T> = Result<T, ConfigError>;

export interface ConfigChange {
  readonly id: string;
  readonly value: ConfigLiteral | undefined;
}

export interface ConfigChangeRequest {
  readonly revision: Digest;
  readonly changes: readonly ConfigChange[];
}

export interface ConfigPlan {
  readonly changes: readonly ChangePreview[];
  readonly impact: SiteImpact;
}

export interface ConfigChanged {
  readonly state: ConfigOptionsState;
  readonly undo: string | undefined;
}

function parseChange(input: unknown): ConfigChange {
  const value = record(input);
  const option = parseConfigOptionId(value['id']);
  return { id: option.id, value: value['value'] === undefined ? undefined : parseOptionValue(option, value['value']) };
}

export function parseConfigChangeRequest(input: unknown): ConfigChangeRequest {
  const value = record(input);
  const changes = list(parseChange)(value['changes']);
  if (changes.length === 0 || changes.length > CONFIG_OPTIONS_LIMITS.changesMax) {
    throw new Error('A request changes one to a few options');
  }
  if (new Set(changes.map((change) => change.id)).size !== changes.length) {
    throw new Error('A request names each option once');
  }
  return { revision: digest(value['revision']), changes };
}
