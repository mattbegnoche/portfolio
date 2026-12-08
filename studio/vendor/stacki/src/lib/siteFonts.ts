
export interface SiteFont {
  readonly name: string;
  readonly cssVariable: string;
}

type SiteFontReader = (projectPath: string) => Promise<readonly SiteFont[]>;

const FRESH_MS = 15_000;

let reader: SiteFontReader | undefined;
let opener: (() => void) | undefined;
let cached: { readonly projectPath: string; readonly readMs: number; readonly fonts: Promise<readonly SiteFont[]> } | undefined;

export function setSiteFontReader(next: SiteFontReader | undefined): void {
  reader = next;
  cached = undefined;
}

export function readSiteFonts(projectPath: string | undefined): Promise<readonly SiteFont[]> {
  if (reader === undefined || projectPath === undefined) {
    return Promise.resolve([]);
  }
  const now = Date.now();
  if (cached !== undefined && cached.projectPath === projectPath && now - cached.readMs < FRESH_MS) {
    return cached.fonts;
  }
  const fonts = reader(projectPath).catch((failure: unknown) => {
    console.warn('Reading the site fonts failed.', failure);
    return [];
  });
  cached = { projectPath, readMs: now, fonts };
  return fonts;
}

export function forgetSiteFonts(): void {
  cached = undefined;
}

export function setFontsOpener(next: (() => void) | undefined): void {
  opener = next;
}

export function fontsOpener(): (() => void) | undefined {
  return opener;
}
