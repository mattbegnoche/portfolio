import { SEO_LIMITS } from '../../../shared/properties/seo/seoLimits';
import type { GeneratedRoute } from '../../../shared/properties/seo/seoGenerated';
import { fillRoute } from '../../../shared/properties/seo/sitemap/sitemapRoutes';
import { toArray, toRecord } from '../../../shared/core/record';
import { projectText, walkProject } from './seoFiles';
import { readPreviewText, type PreviewAsk } from './previewText';
import type { SiteModel } from './siteModel';

const COLLECTION_CALL = /\bget(?:Collection|Entries|Entry)\(\s*['"`]([\w-]{1,64})['"`]/;
const ENTRY_FILE = /\.(?:md|mdx|mdoc|markdown|json|ya?ml|toml)$/i;

export function collectionOf(source: string): string | undefined {
  return COLLECTION_CALL.exec(source)?.[1];
}

function collectionSize(model: SiteModel, name: string): number | undefined {
  for (const folder of [`${model.sourceDirectory}/content/${name}`, `${model.sourceDirectory}/data/${name}`]) {
    const walk = walkProject(model.root, folder);
    const entries = walk.files.filter((file) => ENTRY_FILE.test(file) && !file.split('/').some((part) => part.startsWith('_')));
    if (entries.length > 0) {
      return Math.min(entries.length, SEO_LIMITS.collectionEntriesMax);
    }
  }
  return undefined;
}

export async function previewPaths(
  origin: string,
  route: { readonly file: string; readonly path: string },
  ask: PreviewAsk,
): Promise<readonly string[] | undefined> {
  const answer = await readPreviewText(origin, `/__avb/paths?p=${encodeURIComponent(route.file)}`, ask);
  if (answer.kind !== 'text') {
    return undefined;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(answer.text);
  } catch {
    return undefined;
  }
  const body = toRecord(parsed);
  const entries = toArray(body?.['entries']);
  if (body === undefined || entries === undefined || typeof body['error'] === 'string') {
    return undefined;
  }
  const paths = new Set<string>();
  for (const entry of entries.slice(0, SEO_LIMITS.routePathsMax)) {
    const params = toRecord(toRecord(entry)?.['params']);
    const filled = params === undefined ? undefined : fillRoute(route.path, params);
    if (filled !== undefined) {
      paths.add(filled);
    }
  }
  return [...paths];
}

export async function readRoutes(
  model: SiteModel,
  preview: { readonly origin: string; readonly ask: PreviewAsk } | undefined,
): Promise<readonly GeneratedRoute[]> {
  const dynamic = model.pages.filter((page) => page.kind === 'dynamic').slice(0, SEO_LIMITS.routesMax);
  const routes: GeneratedRoute[] = [];
  for (const page of dynamic) {
    const source = projectText(model.root, page.file) ?? '';
    const collection = collectionOf(source);
    const paths = preview === undefined ? undefined : await previewPaths(preview.origin, page, preview.ask);
    const total = paths?.length ?? (collection === undefined ? undefined : collectionSize(model, collection));
    routes.push({ file: page.file, path: page.path, collection, paths, total });
  }
  return routes;
}

const NOINDEX = [
  /<meta[^>]*name\s*=\s*["']robots["'][^>]*content\s*=\s*["'][^"']*noindex/i,
  /<[A-Za-z][\w.-]*\s[^>]*?\bnoindex(?:\s*=\s*(?:\{\s*true\s*\}|["']true["']))?(?=[\s/>])/,
  /^noindex:\s*true\s*$/m,
] as const;

export function noindexPages(model: SiteModel): readonly string[] {
  return model.pages
    .filter((page) => {
      if (page.kind !== 'page') {
        return false;
      }
      const source = projectText(model.root, page.file) ?? '';
      return NOINDEX.some((pattern) => pattern.test(source));
    })
    .map((page) => page.path);
}
