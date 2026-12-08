
import { assert } from '../../core/assert';

export const FORMATTER_IDS = ['prettier', 'biome', 'vite-plus'] as const;
export type FormatterId = (typeof FORMATTER_IDS)[number];

export type FormatterStatus = 'available' | 'hidden';

export interface CodeStyle {
  readonly useTabs?: boolean;
  readonly tabWidth?: number;
  readonly printWidth?: number;
}

export interface FormatterRunner {
  readonly packageName: string;
  readonly bin: string;
  readonly stdinArguments: (path: string) => readonly string[];
}

export interface FormatterScaffold {
  readonly devDependencies: Readonly<Record<string, string>>;
  readonly configFile: { readonly name: string; readonly text: string } | undefined;
}

export interface FormatterEntry {
  readonly id: FormatterId;
  readonly label: string;
  readonly logo: string;
  readonly status: FormatterStatus;
  readonly runners: readonly FormatterRunner[];
  readonly extensions: readonly string[];
  readonly pluginExtensions: Readonly<Record<string, { readonly packageName: string }>>;
  readonly configFiles: readonly string[];
  readonly packageJsonKey: string | undefined;
  readonly viteConfigPackage: string | undefined;
  readonly packages: readonly string[];
  readonly defaults: Required<CodeStyle>;
  readonly scaffold: FormatterScaffold;
  readonly pluginPrefixes: readonly string[];
  readonly ignoreFiles: readonly string[];
  readonly editor: { readonly formatterId: string; readonly recommendation: string };
  readonly script: {
    readonly commands: readonly string[];
    readonly checkFlags: readonly string[];
    readonly write: string;
    readonly check: string;
  };
}

const SCRIPT_EXTENSIONS = ['.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx', '.mts', '.cts'] as const;

const PRETTIER_CONFIG_TEXT = `${JSON.stringify(
  { plugins: ['prettier-plugin-astro'], overrides: [{ files: '*.astro', options: { parser: 'astro' } }] },
  undefined,
  2,
)}\n`;

const BIOME_CONFIG_TEXT = `${JSON.stringify({ $schema: './node_modules/@biomejs/biome/configuration_schema.json', formatter: { enabled: true } }, undefined, 2)}\n`;

export const FORMATTERS: Readonly<Record<FormatterId, FormatterEntry>> = {
  prettier: {
    id: 'prettier',
    label: 'Prettier',
    logo: 'prettier',
    status: 'available',
    runners: [{ packageName: 'prettier', bin: 'prettier', stdinArguments: (path) => ['--stdin-filepath', path] }],
    extensions: [...SCRIPT_EXTENSIONS, '.json', '.jsonc', '.json5', '.css', '.scss', '.less', '.md', '.mdx', '.html', '.htm', '.vue', '.yaml', '.yml'],
    pluginExtensions: { '.astro': { packageName: 'prettier-plugin-astro' } },
    configFiles: [
      '.prettierrc',
      '.prettierrc.json',
      '.prettierrc.json5',
      '.prettierrc.yaml',
      '.prettierrc.yml',
      '.prettierrc.toml',
      '.prettierrc.js',
      '.prettierrc.cjs',
      '.prettierrc.mjs',
      '.prettierrc.ts',
      '.prettierrc.cts',
      '.prettierrc.mts',
      'prettier.config.js',
      'prettier.config.cjs',
      'prettier.config.mjs',
      'prettier.config.ts',
      'prettier.config.cts',
      'prettier.config.mts',
    ],
    packageJsonKey: 'prettier',
    viteConfigPackage: undefined,
    packages: ['prettier'],
    defaults: { useTabs: false, tabWidth: 2, printWidth: 80 },
    scaffold: {
      devDependencies: { prettier: '^3.10.2', 'prettier-plugin-astro': '^1.1.2' },
      configFile: { name: '.prettierrc', text: PRETTIER_CONFIG_TEXT },
    },
    pluginPrefixes: ['prettier-plugin-', '@prettier/plugin-'],
    ignoreFiles: ['.prettierignore'],
    editor: { formatterId: 'esbenp.prettier-vscode', recommendation: 'esbenp.prettier-vscode' },
    script: { commands: ['prettier'], checkFlags: ['--check', '-c', '--list-different', '-l'], write: 'prettier --write .', check: 'prettier --check .' },
  },
  biome: {
    id: 'biome',
    label: 'Biome',
    logo: 'biome',
    status: 'available',
    runners: [{ packageName: '@biomejs/biome', bin: 'biome', stdinArguments: (path) => ['format', `--stdin-file-path=${path}`] }],
    extensions: [...SCRIPT_EXTENSIONS, '.json', '.jsonc', '.css', '.graphql', '.astro'],
    pluginExtensions: {},
    configFiles: ['biome.json', 'biome.jsonc', '.biome.json', '.biome.jsonc'],
    packageJsonKey: undefined,
    viteConfigPackage: undefined,
    packages: ['@biomejs/biome'],
    defaults: { useTabs: true, tabWidth: 2, printWidth: 80 },
    scaffold: {
      devDependencies: { '@biomejs/biome': '^2.6.10' },
      configFile: { name: 'biome.json', text: BIOME_CONFIG_TEXT },
    },
    pluginPrefixes: [],
    ignoreFiles: [],
    editor: { formatterId: 'biomejs.biome', recommendation: 'biomejs.biome' },
    script: { commands: ['biome format'], checkFlags: [], write: 'biome format --write .', check: 'biome format .' },
  },
  'vite-plus': {
    id: 'vite-plus',
    label: 'Vite+',
    logo: 'vite',
    status: 'available',
    runners: [
      { packageName: 'vite-plus', bin: 'vp', stdinArguments: (path) => ['fmt', `--stdin-filepath=${path}`] },
      { packageName: 'oxfmt', bin: 'oxfmt', stdinArguments: (path) => [`--stdin-filepath=${path}`] },
    ],
    extensions: [...SCRIPT_EXTENSIONS, '.json', '.jsonc', '.json5', '.css', '.scss', '.less', '.md', '.mdx', '.html', '.vue', '.yaml', '.yml', '.toml'],
    pluginExtensions: {},
    configFiles: ['.oxfmtrc.json', '.oxfmtrc.jsonc', 'oxfmt.config.ts', 'oxfmt.config.mts'],
    packageJsonKey: undefined,
    viteConfigPackage: 'vite-plus',
    packages: ['vite-plus', 'oxfmt'],
    defaults: { useTabs: false, tabWidth: 2, printWidth: 100 },
    scaffold: { devDependencies: { 'vite-plus': '^1.9.0' }, configFile: undefined },
    pluginPrefixes: [],
    ignoreFiles: [],
    editor: { formatterId: 'oxc.oxc-vscode', recommendation: 'VoidZero.vite-plus-extension-pack' },
    script: { commands: ['vp fmt', 'oxfmt'], checkFlags: ['--check', '--list-different'], write: 'vp fmt', check: 'vp fmt --check' },
  },
};

export const OFFERED_FORMATTERS: readonly FormatterId[] = FORMATTER_IDS.filter((id) => FORMATTERS[id].status === 'available');

export const CREATE_FORMATTERS = [...OFFERED_FORMATTERS, 'none'] as const;
export type CreateFormatter = FormatterId | 'none';
export const CREATE_FORMATTER_DEFAULT: CreateFormatter = 'prettier';

export function parseCreateFormatter(input: unknown): CreateFormatter {
  if (input === 'none') {
    return input;
  }
  const id = OFFERED_FORMATTERS.find((candidate) => candidate === input);
  if (id === undefined) {
    throw new Error(`Formatter: expected one of ${CREATE_FORMATTERS.join(', ')}`);
  }
  return id;
}

export function parseFormatterId(input: unknown): FormatterId {
  const id = FORMATTER_IDS.find((candidate) => candidate === input);
  if (id === undefined) {
    throw new Error(`Formatter: expected one of ${FORMATTER_IDS.join(', ')}`);
  }
  return id;
}

export function extensionOf(path: string): string {
  const name = path.slice(path.lastIndexOf('/') + 1);
  const dot = name.lastIndexOf('.');
  const extension = dot <= 0 ? '' : name.slice(dot).toLowerCase();
  assert(extension === '' || extension.startsWith('.'), 'extensionOf: an extension starts with a dot');
  assert(!extension.includes('/'), 'extensionOf: an extension is part of the name');
  return extension;
}

export function formatterSupports(entry: FormatterEntry, path: string, installed: ReadonlySet<string>): boolean {
  const extension = extensionOf(path);
  if (extension === '') {
    return false;
  }
  if (entry.extensions.includes(extension)) {
    return true;
  }
  const plugin = entry.pluginExtensions[extension];
  return plugin !== undefined && installed.has(plugin.packageName);
}
