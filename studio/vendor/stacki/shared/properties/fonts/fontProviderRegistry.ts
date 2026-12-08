import { assert } from '../../core/assert';

export const FONT_PROVIDERS = ['local', 'google', 'fontsource', 'bunny', 'fontshare', 'adobe', 'npm', 'googleicons', 'other'] as const;
export type FontProvider = (typeof FONT_PROVIDERS)[number];

export type SettableProvider = Exclude<FontProvider, 'other'>;
export const SETTABLE_PROVIDERS: readonly SettableProvider[] = FONT_PROVIDERS.filter((provider): provider is SettableProvider => provider !== 'other');

export const CATALOG_KINDS = ['fontsource', 'bunny', 'fontshare', 'adobe-kit', 'packages', 'icons', 'files'] as const;
export type CatalogKind = (typeof CATALOG_KINDS)[number];

export const NETWORK_CATALOGS = ['fontsource', 'bunny', 'fontshare', 'adobe-kit'] as const;
export type NetworkCatalog = (typeof NETWORK_CATALOGS)[number];

export const PROVIDER_NEEDS = ['nothing', 'adobe-project', 'package'] as const;
export type ProviderNeed = (typeof PROVIDER_NEEDS)[number];

export interface ProviderSpec {
  readonly catalog: CatalogKind;
  readonly need: ProviderNeed;
  readonly subsets: boolean;
  readonly italic: boolean;
}

export const FONT_PROVIDER_SPECS: Readonly<Record<SettableProvider, ProviderSpec>> = {
  google: { catalog: 'fontsource', need: 'nothing', subsets: true, italic: true },
  fontsource: { catalog: 'fontsource', need: 'nothing', subsets: true, italic: true },
  bunny: { catalog: 'bunny', need: 'nothing', subsets: true, italic: true },
  fontshare: { catalog: 'fontshare', need: 'nothing', subsets: false, italic: true },
  adobe: { catalog: 'adobe-kit', need: 'adobe-project', subsets: false, italic: true },
  npm: { catalog: 'packages', need: 'package', subsets: true, italic: true },
  googleicons: { catalog: 'icons', need: 'nothing', subsets: false, italic: false },
  local: { catalog: 'files', need: 'nothing', subsets: false, italic: true },
};

export const PROVIDER_ORDER: readonly SettableProvider[] = ['google', 'fontsource', 'bunny', 'fontshare', 'adobe', 'npm', 'googleicons', 'local'];

export const ONLINE_PROVIDER_ORDER = PROVIDER_ORDER.filter((provider): provider is Exclude<SettableProvider, 'local'> => provider !== 'local');

export function providerSpecOf(provider: SettableProvider): ProviderSpec {
  const spec = FONT_PROVIDER_SPECS[provider];
  assert(CATALOG_KINDS.includes(spec.catalog), 'A provider names a known catalog');
  assert((spec.catalog === 'files') === (provider === 'local'), 'Only the local provider is the person’s own files');
  return spec;
}

export function isSettableProvider(value: string): value is SettableProvider {
  return SETTABLE_PROVIDERS.some((provider) => provider === value);
}


const ADOBE_PROJECT = /^[a-z0-9]{5,32}$/;

export function isAdobeProjectId(value: string): boolean {
  return ADOBE_PROJECT.test(value);
}

const PACKAGE_NAME = /^(?:@[a-z0-9][a-z0-9._~-]*\/)?[a-z0-9][a-z0-9._~-]*$/;
export const PACKAGE_NAME_CHARS_MAX = 214;

export function isPackageName(value: string): boolean {
  return value.length <= PACKAGE_NAME_CHARS_MAX && PACKAGE_NAME.test(value) && !value.includes('..');
}

export const GOOGLE_ICON_FAMILIES = [
  'Material Symbols Outlined',
  'Material Symbols Rounded',
  'Material Symbols Sharp',
  'Material Icons',
  'Material Icons Outlined',
  'Material Icons Round',
  'Material Icons Sharp',
  'Material Icons Two Tone',
] as const;
