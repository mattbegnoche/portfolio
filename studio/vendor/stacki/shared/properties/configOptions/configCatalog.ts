import { assert } from '../../core/assert';
import { ASTRO_CATALOG_VERSION, ASTRO_OPTIONS } from '../generated/astroConfigCatalog';
import { parseFieldValue, type SiteFieldId } from '../siteSettings/siteSettingsContract';
import { CONFIG_GROUPS, groupOfUncurated, type ConfigGroupId } from './configGroups';
import { CONFIG_OPTIONS_LIMITS } from './configOptionsLimits';
import { CURATED_CONTENT } from './curatedContent';
import { CURATED_EXPERIMENTAL } from './curatedExperimental';
import type { CuratedOption, ReadOnlyReason } from './curatedOption';
import { CURATED_SERVER } from './curatedServer';
import { CURATED_SITE } from './curatedSite';
import { parseTypedValue, type ConfigLiteral, type OptionFormats, type OptionType, type SchemaOption } from './optionTypes';
import { CURATED_VITE, VITE_OPTIONS } from './viteOptions';

export { ASTRO_CATALOG_VERSION };

export type ControlKind = 'switch' | 'dropdown' | 'text' | 'number' | 'chips' | 'map' | 'records' | 'prefetch' | 'code';

export interface ConfigOption {
  readonly id: string;
  readonly path: readonly string[];
  readonly group: ConfigGroupId;
  readonly type: OptionType;
  readonly control: ControlKind;
  readonly formats: OptionFormats;
  readonly fallback: ConfigLiteral | undefined;
  readonly since: string | undefined;
  readonly curated: CuratedOption | undefined;
  readonly readOnly: ReadOnlyReason | undefined;
  readonly siteField: SiteFieldId | undefined;
}

export const CURATED_OPTIONS: readonly CuratedOption[] = [...CURATED_SITE, ...CURATED_SERVER, ...CURATED_CONTENT, ...CURATED_EXPERIMENTAL, ...CURATED_VITE];

function controlOf(type: OptionType, curated: CuratedOption | undefined): ControlKind {
  if (curated?.readOnly !== undefined) {
    return 'code';
  }
  if (curated?.siteField === 'prefetch') {
    return 'prefetch';
  }
  switch (type.kind) {
    case 'boolean':
      return 'switch';
    case 'choice':
      return 'dropdown';
    case 'text':
      return 'text';
    case 'number':
      return 'number';
    case 'list':
    case 'numberList':
    case 'textOrList':
      return 'chips';
    case 'map':
      return 'map';
    case 'records':
      return 'records';
    case 'code':
      return 'code';
    default: {
      const exhaustive: never = type;
      return exhaustive;
    }
  }
}

function sinceOf(path: string, schema: ReadonlyMap<string, SchemaOption>): string | undefined {
  const segments = path.split('.');
  for (let length = segments.length; length > 0; length -= 1) {
    const found = schema.get(segments.slice(0, length).join('.'));
    if (found !== undefined) {
      return found.since;
    }
  }
  return undefined;
}

function optionOf(
  path: string,
  group: ConfigGroupId,
  schema: SchemaOption | undefined,
  curated: CuratedOption | undefined,
  since: string | undefined,
): ConfigOption {
  const type = curated?.type ?? schema?.type;
  assert(type !== undefined, `A catalog option has a type: ${path}`);
  const segments = path.split('.');
  assert(segments.length <= CONFIG_OPTIONS_LIMITS.pathSegmentsMax, `A catalog path is short: ${path}`);
  return {
    id: path,
    path: segments,
    group,
    type,
    control: controlOf(type, curated),
    formats: { key: curated?.keyFormat ?? 'plain', value: curated?.format ?? 'plain' },
    fallback: curated?.fallback ?? schema?.fallback,
    since,
    curated,
    readOnly: curated?.readOnly,
    siteField: curated?.siteField,
  };
}

function isAncestor(path: string, of: string): boolean {
  return of.startsWith(`${path}.`);
}

function buildCatalog(): readonly ConfigOption[] {
  const schema = new Map([...ASTRO_OPTIONS, ...VITE_OPTIONS].map((option) => [option.path, option]));
  const curatedPaths = new Set(CURATED_OPTIONS.map((option) => option.path));
  assert(curatedPaths.size === CURATED_OPTIONS.length, 'Each option is curated once');
  const curated = CURATED_OPTIONS.map((option) => optionOf(option.path, option.group, schema.get(option.path), option, sinceOf(option.path, schema)));
  const rest = [...schema.values()]
    .filter((option) => !curatedPaths.has(option.path) && !CURATED_OPTIONS.some((each) => isAncestor(option.path, each.path)))
    .map((option) => optionOf(option.path, groupOfUncurated(option.path), option, undefined, option.since));
  const all = [...curated, ...rest];
  const ordered = CONFIG_GROUPS.flatMap((group) => all.filter((option) => option.group === group));
  assert(ordered.length === all.length, 'Every option has a group');
  assert(ordered.length <= CONFIG_OPTIONS_LIMITS.optionsMax, 'The catalog is bounded');
  return ordered;
}

export const CONFIG_OPTIONS: readonly ConfigOption[] = buildCatalog();

export const UNCURATED_HELP_REASON = 'Shown by its exact astro.config key and type, which is what to look up in Astro’s reference.';

export function helpSourceOf(option: ConfigOption): { readonly kind: 'words'; readonly key: string } | { readonly kind: 'raw'; readonly reason: string } {
  return option.curated === undefined ? { kind: 'raw', reason: UNCURATED_HELP_REASON } : { kind: 'words', key: option.curated.help };
}
const BY_ID: ReadonlyMap<string, ConfigOption> = new Map(CONFIG_OPTIONS.map((option) => [option.id, option]));

export function configOption(id: string): ConfigOption | undefined {
  return BY_ID.get(id);
}

export function parseConfigOptionId(input: unknown): ConfigOption {
  if (typeof input !== 'string' || input.length > CONFIG_OPTIONS_LIMITS.pathCharsMax) {
    throw new Error('Unknown option');
  }
  const found = BY_ID.get(input);
  if (found === undefined) {
    throw new Error('Unknown option');
  }
  return found;
}

export function isEditable(option: ConfigOption): boolean {
  return option.control !== 'code';
}

export function parseOptionValue(option: ConfigOption, input: unknown): ConfigLiteral {
  if (!isEditable(option)) {
    throw new Error('This option is changed as code');
  }
  if (option.siteField !== undefined) {
    return parseFieldValue(option.siteField, input);
  }
  return parseTypedValue(option.type, option.formats, input);
}

function versionParts(version: string): readonly number[] {
  return (/^(\d+)\.(\d+)\.(\d+)/.exec(version)?.slice(1) ?? []).map(Number);
}

export function supportedOn(option: Pick<ConfigOption, 'since'>, version: string | undefined): boolean {
  if (option.since === undefined || version === undefined) {
    return true;
  }
  const have = versionParts(version);
  const need = versionParts(option.since);
  if (have.length !== 3 || need.length !== 3) {
    return true;
  }
  for (let index = 0; index < 3; index += 1) {
    const difference = (have[index] ?? 0) - (need[index] ?? 0);
    if (difference !== 0) {
      return difference > 0;
    }
  }
  return true;
}
