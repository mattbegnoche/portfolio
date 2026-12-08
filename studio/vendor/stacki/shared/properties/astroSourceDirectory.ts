import { assert } from '../core/assert';
import { readConfigText, settingOf } from './astroConfigText';
import { parseProjectFolder } from './projectFolders';

export const ASTRO_CONFIG_FILES = ['astro.config.mjs', 'astro.config.js', 'astro.config.mts', 'astro.config.ts', 'astro.config.cjs'] as const;

export const ASTRO_SOURCE_DIRECTORY_DEFAULT = 'src';

export function sourceDirectoryFromConfig(text: string): string | undefined {
  const setting = settingOf(readConfigText(text), 'srcDir');
  if (setting.kind !== 'literal') {
    return undefined;
  }
  return projectFolderOfLiteral(setting.value);
}

export function projectFolderOfLiteral(literal: string): string | undefined {
  const relative = literal.trim().replace(/^\.\//, '').replace(/\/+$/, '');
  try {
    return parseProjectFolder(relative);
  } catch {
    return undefined;
  }
}

export function pagesFolderOf(sourceDirectory: string | undefined): string {
  const folder = `${sourceDirectory ?? ASTRO_SOURCE_DIRECTORY_DEFAULT}/pages`;
  assert(!folder.startsWith('/'), 'pagesFolderOf: the folder is project-relative');
  return folder;
}
