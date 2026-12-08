import { assert } from '../../core/assert';
import { FONT_STYLES, type FontStyle } from './fontsContract';
import { isFamilyName } from './fontNames';

export const CATALOG_HOSTS = ['api.fontsource.org', 'cdn.jsdelivr.net', 'fonts.bunny.net', 'api.fontshare.com', 'cdn.fontshare.com', 'typekit.com'] as const;

export const CATALOG_URL = 'https://api.fontsource.org/v1/fonts';

export const CATALOG_LIMITS = {
  bodyBytesMax: 6 * 1024 * 1024,
  familiesMax: 4_000,
  skippedPercentMax: 10,
  subsetsMax: 64,
  weightsMax: 18,
  facesMax: 64,
  pagesMax: 20,
  projectFamiliesMax: 200,
  previewBytesMax: 1024 * 1024,
  freshMsMax: 24 * 60 * 60 * 1000,
  queryCharsMax: 100,
} as const satisfies Record<string, number>;

export type CatalogPreview =
  | { readonly kind: 'fontsource' }
  | { readonly kind: 'bunny' }
  | { readonly kind: 'fontshare'; readonly faces: readonly FontshareFace[] }
  | { readonly kind: 'none' };

export interface FontshareFace {
  readonly weight: number;
  readonly style: FontStyle;
  readonly key: string;
}

export interface CatalogFamily {
  readonly id: string;
  readonly family: string;
  readonly subsets: readonly string[];
  readonly weights: readonly number[];
  readonly styles: readonly FontStyle[];
  readonly defaultSubset: string;
  readonly variable: boolean;
  readonly category: string;
  readonly google: boolean;
  readonly preview: CatalogPreview;
  readonly license: string | undefined;
}

export interface FontCatalog {
  readonly fetchedMs: number;
  readonly families: readonly CatalogFamily[];
}

const ID = /^[a-z0-9][a-z0-9-]{0,99}$/;
const SUBSET = /^[a-z][a-z0-9-]{0,40}$/;
const WORD = /^[a-z][a-z0-9-]{0,39}$/;
const FONTSHARE_KEY = /^[A-Z0-9]{32}\/[A-Z0-9]{32}\/[A-Z0-9]{32}$/;

export function isFontshareKey(value: string): boolean {
  return FONTSHARE_KEY.test(value);
}

export function isCategoryWord(value: string): boolean {
  return WORD.test(value);
}

export function isCatalogId(value: string): boolean {
  return ID.test(value);
}

export function isSubset(value: string): boolean {
  return SUBSET.test(value);
}

export function field(input: object, key: string): unknown {
  return Reflect.get(input, key);
}

export function textList(input: unknown, max: number, valid: (value: string) => boolean): readonly string[] | undefined {
  if (!Array.isArray(input) || input.length > max) {
    return undefined;
  }
  const values: readonly unknown[] = input;
  const kept = values.filter((value): value is string => typeof value === 'string' && valid(value));
  return kept.length === values.length ? [...new Set(kept)] : undefined;
}

export function weightList(input: unknown): readonly number[] | undefined {
  if (!Array.isArray(input) || input.length === 0 || input.length > CATALOG_LIMITS.weightsMax) {
    return undefined;
  }
  const values: readonly unknown[] = input;
  const weights = values.filter((value): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 1 && value <= 1000);
  return weights.length === values.length ? [...new Set(weights)].sort((first, second) => first - second) : undefined;
}

export function parseCatalogFamily(input: unknown): CatalogFamily | undefined {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return undefined;
  }
  const id = field(input, 'id');
  const family = field(input, 'family');
  const defaultSubset = field(input, 'defSubset');
  const variable = field(input, 'variable');
  const category = field(input, 'category');
  const type = field(input, 'type');
  const subsets = textList(field(input, 'subsets'), CATALOG_LIMITS.subsetsMax, isSubset);
  const styles = textList(field(input, 'styles'), FONT_STYLES.length, (value) => FONT_STYLES.some((style) => style === value));
  const weights = weightList(field(input, 'weights'));
  if (typeof id !== 'string' || !isCatalogId(id) || typeof family !== 'string' || !isFamilyName(family)) {
    return undefined;
  }
  if (subsets === undefined || subsets.length === 0 || styles === undefined || styles.length === 0 || weights === undefined) {
    return undefined;
  }
  if (typeof defaultSubset !== 'string' || !subsets.includes(defaultSubset) || typeof variable !== 'boolean') {
    return undefined;
  }
  return {
    id,
    family,
    subsets,
    weights,
    styles: FONT_STYLES.filter((style) => styles.includes(style)),
    defaultSubset,
    variable,
    category: typeof category === 'string' && WORD.test(category) ? category : 'other',
    google: type === 'google',
    preview: { kind: 'fontsource' },
    license: undefined,
  };
}

export type CatalogParse = { readonly kind: 'catalog'; readonly families: readonly CatalogFamily[] } | { readonly kind: 'refused' };

export function parseCatalog(input: unknown): CatalogParse {
  if (!Array.isArray(input) || input.length === 0 || input.length > CATALOG_LIMITS.familiesMax) {
    return { kind: 'refused' };
  }
  const entries: readonly unknown[] = input;
  return collectFamilies(entries, parseCatalogFamily);
}

export function collectFamilies<T>(entries: readonly T[], parse: (entry: T) => CatalogFamily | undefined): CatalogParse {
  assert(entries.length <= CATALOG_LIMITS.familiesMax, 'A catalog reply is bounded before it is read');
  const families: CatalogFamily[] = [];
  const ids = new Set<string>();
  for (const entry of entries) {
    const family = parse(entry);
    if (family !== undefined && !ids.has(family.id)) {
      ids.add(family.id);
      families.push(family);
    }
  }
  const skipped = entries.length - families.length;
  if (families.length === 0 || skipped * 100 > entries.length * CATALOG_LIMITS.skippedPercentMax) {
    return { kind: 'refused' };
  }
  assert(families.length <= CATALOG_LIMITS.familiesMax, 'The catalog is bounded');
  return { kind: 'catalog', families };
}

function normalized(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function searchCatalog(families: readonly CatalogFamily[], query: string, only: 'all' | 'google'): readonly CatalogFamily[] {
  assert(families.length <= CATALOG_LIMITS.familiesMax, 'A search reads a bounded catalog');
  const wanted = normalized(query.slice(0, CATALOG_LIMITS.queryCharsMax));
  if (wanted.length === 0) {
    return [];
  }
  const ranked: { readonly family: CatalogFamily; readonly rank: number }[] = [];
  for (const family of families) {
    if (only === 'google' && !family.google) {
      continue;
    }
    const name = normalized(family.family);
    const rank = name.startsWith(wanted) ? 0 : ` ${name}`.includes(` ${wanted}`) ? 1 : name.includes(wanted) ? 2 : 3;
    if (rank < 3) {
      ranked.push({ family, rank });
    }
  }
  ranked.sort((first, second) => first.rank - second.rank || first.family.family.localeCompare(second.family.family));
  assert(ranked.length <= families.length, 'A search finds no more than the catalog holds');
  return ranked.map((each) => each.family);
}

export function catalogFamilyNamed(families: readonly CatalogFamily[], name: string): CatalogFamily | undefined {
  const wanted = normalized(name);
  return families.find((family) => normalized(family.family) === wanted);
}

export type PreviewFace =
  | { readonly kind: 'fontsource' | 'bunny'; readonly id: string; readonly subset: string; readonly weight: number; readonly style: FontStyle }
  | { readonly kind: 'fontshare'; readonly key: string; readonly weight: number; readonly style: FontStyle };

export function previewUrlOf(face: PreviewFace): string {
  assert(Number.isSafeInteger(face.weight), 'A preview names a whole weight');
  assert(face.weight >= 1, 'A preview weight is at least 1');
  assert(face.weight <= 1000, 'A preview weight is at most 1000');
  let url: string;
  switch (face.kind) {
    case 'fontsource':
    case 'bunny':
      assert(isCatalogId(face.id), 'A preview names a catalog id');
      assert(isSubset(face.subset), 'A preview names a character set');
      url =
        face.kind === 'fontsource'
          ? `https://cdn.jsdelivr.net/fontsource/fonts/${face.id}@latest/${face.subset}-${face.weight}-${face.style}.woff2`
          : `https://fonts.bunny.net/${face.id}/files/${face.id}-${face.subset}-${face.weight}-${face.style}.woff2`;
      break;
    case 'fontshare':
      assert(isFontshareKey(face.key), 'A preview names a Fontshare file');
      url = `https://cdn.fontshare.com/wf/${face.key}.woff2`;
      break;
    default: {
      const exhaustive: never = face;
      return exhaustive;
    }
  }
  assert(isCatalogHostUrl(url), 'A preview stays on the allowed hosts');
  return url;
}

export function isCatalogHostUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && CATALOG_HOSTS.some((host) => host === parsed.hostname) && parsed.port === '';
  } catch {
    return false;
  }
}

export function parseCatalogReply(input: unknown): FontCatalog {
  if (typeof input !== 'object' || input === null) {
    throw new Error('A catalog is an object');
  }
  const fetchedMs = field(input, 'fetchedMs');
  const families = field(input, 'families');
  if (typeof fetchedMs !== 'number' || !Number.isSafeInteger(fetchedMs) || fetchedMs < 0) {
    throw new Error('A catalog says when it was downloaded');
  }
  if (!Array.isArray(families) || families.length > CATALOG_LIMITS.familiesMax) {
    throw new Error('A catalog is a bounded list');
  }
  const entries: readonly unknown[] = families;
  return { fetchedMs, families: entries.map(parseCatalogFamilyReply) };
}

export function parseCatalogFamilyReply(entry: unknown): CatalogFamily {
  if (typeof entry !== 'object' || entry === null) {
    throw new Error('A catalog family is an object');
  }
  const family = parseCatalogFamily({
    ...entry,
    defSubset: field(entry, 'defaultSubset'),
    type: field(entry, 'google') === true ? 'google' : 'other',
  });
  if (family === undefined) {
    throw new Error('A catalog family is well formed');
  }
  const license = field(entry, 'license');
  if (license !== undefined && (typeof license !== 'string' || !WORD.test(license))) {
    throw new Error('A licence is a short word');
  }
  return { ...family, preview: parsePreview(field(entry, 'preview')), license };
}

function parsePreview(input: unknown): CatalogPreview {
  if (input === undefined) {
    return { kind: 'fontsource' };
  }
  if (typeof input !== 'object' || input === null) {
    throw new Error('A preview is an object');
  }
  const kind = field(input, 'kind');
  switch (kind) {
    case 'fontsource':
    case 'bunny':
    case 'none':
      return { kind };
    case 'fontshare': {
      const faces = field(input, 'faces');
      if (!Array.isArray(faces) || faces.length > CATALOG_LIMITS.facesMax) {
        throw new Error('Fontshare faces are a bounded list');
      }
      const listed: readonly unknown[] = faces;
      return { kind, faces: listed.map(parseFontshareFace) };
    }
    default:
      throw new Error('A preview is of a known kind');
  }
}

export function parseFontshareFace(input: unknown): FontshareFace {
  if (typeof input !== 'object' || input === null) {
    throw new Error('A Fontshare face is an object');
  }
  const weight = field(input, 'weight');
  const style = FONT_STYLES.find((each) => each === field(input, 'style'));
  const key = field(input, 'key');
  if (typeof weight !== 'number' || !Number.isSafeInteger(weight) || weight < 1 || weight > 1000 || style === undefined) {
    throw new Error('A Fontshare face has a weight and a style');
  }
  if (typeof key !== 'string' || !isFontshareKey(key)) {
    throw new Error('A Fontshare face names its file');
  }
  return { weight, style, key };
}

export type OnlinePreviewRequest = PreviewFace;

export function parseOnlinePreviewRequest(input: unknown): OnlinePreviewRequest {
  if (typeof input !== 'object' || input === null) {
    throw new Error('A preview request is an object');
  }
  const kind = field(input, 'kind') ?? 'fontsource';
  const weight = field(input, 'weight');
  const style = FONT_STYLES.find((each) => each === field(input, 'style'));
  if (typeof weight !== 'number' || !Number.isSafeInteger(weight) || weight < 1 || weight > 1000) {
    throw new Error('A preview names a weight');
  }
  if (style === undefined) {
    throw new Error('A preview names a style');
  }
  if (kind === 'fontshare') {
    const key = field(input, 'key');
    if (typeof key !== 'string' || !isFontshareKey(key)) {
      throw new Error('A Fontshare preview names its file');
    }
    return { kind, key, weight, style };
  }
  if (kind !== 'fontsource' && kind !== 'bunny') {
    throw new Error('A preview is of a known provider');
  }
  const id = field(input, 'id');
  const subset = field(input, 'subset');
  if (typeof id !== 'string' || !isCatalogId(id) || typeof subset !== 'string' || !isSubset(subset)) {
    throw new Error('A preview names a catalog id and a character set');
  }
  return { kind, id, subset, weight, style };
}

export function previewFaceOf(family: CatalogFamily, weight: number, style: FontStyle): PreviewFace | undefined {
  switch (family.preview.kind) {
    case 'fontsource':
    case 'bunny':
      return { kind: family.preview.kind, id: family.id, subset: family.defaultSubset, weight, style };
    case 'fontshare': {
      const face = family.preview.faces.find((each) => each.weight === weight && each.style === style);
      return face === undefined ? undefined : { kind: 'fontshare', key: face.key, weight, style };
    }
    case 'none':
      return undefined;
    default: {
      const exhaustive: never = family.preview;
      return exhaustive;
    }
  }
}
