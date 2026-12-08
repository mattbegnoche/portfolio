import { assert } from '../../shared/core/assert';

export interface SearchableOption {
  readonly label: string;
  readonly hint?: string;
  readonly group?: string;
  readonly keywords?: string;
  readonly pinned?: boolean;
}

export function searchMatches<O extends SearchableOption>(options: readonly O[], queryText: string): readonly O[] {
  assert(queryText !== '', 'searchMatches: a search has text');
  const ranked: { readonly option: O; readonly rank: number }[] = [];
  for (const option of options) {
    const rank = option.pinned === true ? -1 : searchRank(option, queryText);
    if (rank !== undefined) {
      ranked.push({ option, rank });
    }
  }
  if (options.some((option) => option.group !== undefined)) {
    return ranked.map((entry) => entry.option);
  }
  const nearness = (entry: { readonly option: O; readonly rank: number }): number => (entry.rank <= 1 ? entry.option.label.length : 0);
  return [...ranked].sort((first, second) => first.rank - second.rank || nearness(first) - nearness(second)).map((entry) => entry.option);
}

function searchRank(option: SearchableOption, queryText: string): number | undefined {
  const label = foldForSearch(option.label);
  const words = foldForSearch(option.keywords ?? '')
    .split(/\s+/)
    .filter((word) => word !== '');
  if (label === queryText || words.includes(queryText)) {
    return 0;
  }
  if (label.startsWith(queryText) || words.some((word) => word.startsWith(queryText))) {
    return 1;
  }
  const haystack = foldForSearch(`${option.label} ${option.hint || ''} ${option.group || ''} ${option.keywords || ''}`);
  return haystack.includes(queryText) ? 2 : undefined;
}

export function foldForSearch(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}
