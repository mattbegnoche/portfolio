import type { MessageKey } from '../i18n/messageRef';

export const CONFIG_GROUPS = [
  'site',
  'i18n',
  'hosting',
  'folders',
  'building',
  'server',
  'images',
  'markdown',
  'prefetch',
  'security',
  'experimental',
  'vite',
  'more',
] as const;
export type ConfigGroupId = (typeof CONFIG_GROUPS)[number];

export const CONFIG_ICONS = [
  'globe',
  'bubbleText',
  'cloud',
  'folder',
  'box',
  'server',
  'image',
  'markdown',
  'gauge',
  'lock',
  'sparkle',
  'code',
  'more',
] as const;
export type ConfigIcon = (typeof CONFIG_ICONS)[number];

export interface GroupWords {
  readonly label: MessageKey;
  readonly help: MessageKey;
  readonly icon: ConfigIcon;
}

export const CONFIG_GROUP_WORDS: Readonly<Record<ConfigGroupId, GroupWords>> = {
  site: { label: 'config.group.site', help: 'config.group.siteHelp', icon: 'globe' },
  i18n: { label: 'config.group.i18n', help: 'config.group.i18nHelp', icon: 'bubbleText' },
  hosting: { label: 'config.group.hosting', help: 'config.group.hostingHelp', icon: 'cloud' },
  folders: { label: 'config.group.folders', help: 'config.group.foldersHelp', icon: 'folder' },
  building: { label: 'config.group.building', help: 'config.group.buildingHelp', icon: 'box' },
  server: { label: 'config.group.server', help: 'config.group.serverHelp', icon: 'server' },
  images: { label: 'config.group.images', help: 'config.group.imagesHelp', icon: 'image' },
  markdown: { label: 'config.group.markdown', help: 'config.group.markdownHelp', icon: 'markdown' },
  prefetch: { label: 'config.group.prefetch', help: 'config.group.prefetchHelp', icon: 'gauge' },
  security: { label: 'config.group.security', help: 'config.group.securityHelp', icon: 'lock' },
  experimental: { label: 'config.group.experimental', help: 'config.group.experimentalHelp', icon: 'sparkle' },
  vite: { label: 'config.group.vite', help: 'config.group.viteHelp', icon: 'code' },
  more: { label: 'config.group.more', help: 'config.group.moreHelp', icon: 'more' },
};

export function groupOfUncurated(path: string): ConfigGroupId {
  return path.startsWith('experimental.') ? 'experimental' : 'more';
}
