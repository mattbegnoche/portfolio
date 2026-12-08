import { useState, type ReactNode } from 'react';
import { assert } from '../../shared/core/assert';
import Dropdown, { type DropdownOption } from './Dropdown';
import { FileIcon, FolderIcon, GlobeIcon } from './Icons';
import './sitePathPicker.css';

export interface SitePathChoice {
  readonly path: string;
  readonly folder: boolean;
}

export const CUSTOM_PATH = '\u0000custom';
export const SITE_PATH = '/';
const CHOICES_MAX = 2_000;

export type SitePathShown = { readonly kind: 'choice'; readonly path: string } | { readonly kind: 'custom'; readonly text: string };

export function sitePathShown(path: string, choices: readonly SitePathChoice[], options: { readonly site: boolean }): SitePathShown {
  if (options.site && path === SITE_PATH) {
    return { kind: 'choice', path };
  }
  if (path !== '' && choices.some((choice) => choice.path === path)) {
    return { kind: 'choice', path };
  }
  return { kind: 'custom', text: path };
}

export function sitePathChoices(pages: readonly string[]): readonly SitePathChoice[] {
  const folders = new Set<string>();
  const single: SitePathChoice[] = [];
  for (const page of pages.slice(0, CHOICES_MAX)) {
    const parts = page.split('/').filter((part) => part !== '');
    for (let length = 1; length < parts.length; length += 1) {
      const folder = parts.slice(0, length);
      if (folder.every((part) => !part.includes('['))) {
        folders.add(`/${folder.join('/')}/`);
      }
    }
    if (!folders.has(page)) {
      single.push({ path: page, folder: false });
    }
  }
  const choices = [...[...folders].map((path) => ({ path, folder: true })), ...single.filter((choice) => !folders.has(choice.path))].sort((left, right) =>
    left.path.localeCompare(right.path),
  );
  assert(choices.length <= CHOICES_MAX * 2, 'sitePathChoices: the choices are bounded');
  return choices;
}

export interface SitePathPickerWords {
  readonly label: string;
  readonly search: string;
  readonly folderAll: string;
  readonly site: string | undefined;
  readonly placeholder: string | undefined;
}

export function SitePathPicker(props: {
  readonly path: string;
  readonly choices: readonly SitePathChoice[];
  readonly words: SitePathPickerWords;
  readonly disabled: boolean;
  readonly invalid: boolean;
  readonly custom: { readonly label: string; readonly field: ReactNode } | undefined;
  readonly onChoose: (path: string) => void;
}) {
  const [forceCustom, setForceCustom] = useState(false);
  const site = props.words.site !== undefined;
  const shown = sitePathShown(props.path, props.choices, { site });
  const custom = props.custom !== undefined && (forceCustom || shown.kind === 'custom');
  const options: DropdownOption<string>[] = [
    ...(props.words.site === undefined ? [] : [{ value: SITE_PATH, label: SITE_PATH, hint: props.words.site, icon: <GlobeIcon size={12} /> }]),
    ...props.choices.slice(0, CHOICES_MAX).map((choice) => ({
      value: choice.path,
      label: choice.path,
      ...(choice.folder ? { hint: props.words.folderAll } : {}),
      icon: choice.folder ? <FolderIcon size={12} /> : <FileIcon size={12} />,
    })),
    ...(props.custom === undefined ? [] : [{ value: CUSTOM_PATH, label: props.custom.label }]),
  ];
  assert(options.length <= CHOICES_MAX + 2, 'SitePathPicker: the menu is bounded');
  return (
    <span className={custom ? 'site-path-picker site-path-custom' : 'site-path-picker'} data-site-path-picker={custom ? 'custom' : 'choice'}>
      <Dropdown<string>
        ariaLabel={props.words.label}
        className="site-path-menu"
        menuWidthMin={240}
        searchable
        searchPlaceholder={props.words.search}
        value={custom ? CUSTOM_PATH : shown.kind === 'choice' ? props.path : ''}
        {...(props.words.placeholder === undefined ? {} : { placeholder: props.words.placeholder })}
        options={options}
        disabled={props.disabled}
        invalid={props.invalid}
        livePreview={false}
        onChange={(next) => {
          if (next === CUSTOM_PATH) {
            setForceCustom(true);
            return;
          }
          setForceCustom(false);
          if (next !== props.path) {
            props.onChoose(next);
          }
        }}
      />
      {custom && props.custom?.field}
    </span>
  );
}
