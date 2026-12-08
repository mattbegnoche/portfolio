import { assert } from '../../shared/core/assert';
import { codeInfo } from './markdownWrite';
import { SHIKI_LANGUAGES } from './shikiLanguages';

export const PLAIN_LANGUAGE = '';

export interface CodeLanguageChoice {
  readonly value: string;
  readonly label: string;
  readonly keywords: string;
}

const BY_NAME: ReadonlyMap<string, string> = new Map(
  SHIKI_LANGUAGES.flatMap(([id, , aliases]) => [[id, id] as const, ...aliases.map((alias) => [alias, id] as const)]),
);

export function languageIdOf(name: string): string {
  const id = BY_NAME.get(name.toLowerCase());
  return id ?? name;
}

export function codeLanguageChoices(current: string, plainLabel: string): readonly CodeLanguageChoice[] {
  const rows: CodeLanguageChoice[] = [{ value: PLAIN_LANGUAGE, label: plainLabel, keywords: 'text plaintext txt' }];
  const currentId = current === PLAIN_LANGUAGE ? PLAIN_LANGUAGE : languageIdOf(current);
  if (currentId !== PLAIN_LANGUAGE && !BY_NAME.has(currentId.toLowerCase())) {
    rows.push({ value: currentId, label: currentId, keywords: '' });
  }
  for (const [id, name, aliases] of SHIKI_LANGUAGES) {
    rows.push({ value: id, label: name, keywords: [id, ...aliases].join(' ') });
  }
  assert(rows.length > SHIKI_LANGUAGES.length, 'The picker lists every Shiki language and no language');
  assert(new Set(rows.map((row) => row.value)).size === rows.length, 'No language is listed twice');
  return rows;
}

export function blockLanguage(block: Element): string {
  const code = block.querySelector('code');
  const classes = `${code?.getAttribute('class') ?? ''} ${block.getAttribute('class') ?? ''}`;
  return /(?:^|\s)language-([\w#+.-]+)/.exec(classes)?.[1] ?? PLAIN_LANGUAGE;
}

export function setBlockLanguage(block: Element, language: string): boolean {
  assert(block.localName === 'pre', 'A code block is a pre');
  assert(language === PLAIN_LANGUAGE || /^[\w#+.-]{1,64}$/.test(language), 'A language is a fence name');
  const current = blockLanguage(block);
  if (languageIdOf(current) === languageIdOf(language)) {
    return false;
  }
  let code = block.querySelector('code');
  if (code === null) {
    code = block.ownerDocument.createElement('code');
    code.append(...block.childNodes);
    block.append(code);
  }
  const kept = (code.getAttribute('class') ?? '').split(/\s+/).filter((name) => name !== '' && !name.startsWith('language-'));
  const classes = language === PLAIN_LANGUAGE ? kept : [...kept, `language-${language}`];
  if (classes.length === 0) {
    code.removeAttribute('class');
  } else {
    code.setAttribute('class', classes.join(' '));
  }
  block.classList.remove(...[...block.classList].filter((name) => name.startsWith('language-')));
  if (block.getAttribute('class') === '') {
    block.removeAttribute('class');
  }
  const info = block.getAttribute('data-info');
  if (info !== null) {
    const next = codeInfo(language === PLAIN_LANGUAGE ? undefined : language, info, { infos: new Map() });
    if (next.trim() === '') {
      block.removeAttribute('data-info');
    } else {
      block.setAttribute('data-info', next);
    }
  }
  assert(blockLanguage(block) === language, 'The block names the chosen language');
  return true;
}
