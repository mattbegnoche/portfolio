import type { GeneratedReply, GeneratedResult } from '../../../shared/properties/seo/seoGenerated';
import { NO_GENERATED } from '../../../shared/properties/seo/seoGenerated';
import type { SeoTarget } from '../../../shared/properties/seo/seoContract';
import { assert } from '../../../shared/core/assert';
import { builtAtMs, builtReader, gatherRobots, gatherSitemap, previewReader, type Gathered } from './generatedFiles';
import { noindexPages, readRoutes } from './generatedRoutes';
import type { PreviewAsk } from './previewText';
import { describeRobots } from './robotsState';
import { describeSitemap } from './sitemapState';
import { previewXml } from './sitemapXmlPreview';
import { servedPath, type SiteModel } from './siteModel';

export interface GeneratedAccess {
  readonly previewOrigin: string | undefined;
  readonly ask: PreviewAsk;
  readonly canBuild: boolean;
}

export function asResult(gathered: Gathered, origin: GeneratedResult['origin'], madeAtMs: number | undefined): GeneratedResult | undefined {
  if (gathered.kind === 'problem') {
    return undefined;
  }
  assert(gathered.files.length > 0, 'A gathering that found something holds a file');
  return { origin, accuracy: 'exact', files: gathered.files, filesSkipped: gathered.skipped, madeAtMs };
}

async function lastBuild(model: SiteModel, first: string, gather: typeof gatherRobots): Promise<GeneratedResult | undefined> {
  const gathered = await gather(first, builtReader({ kind: 'project', root: model.root, folder: model.outputDirectory }, model.base));
  return asResult(gathered, 'last-build', builtAtMs(model.root, model.outputDirectory, model.base, first));
}

async function served(first: string, gather: typeof gatherRobots, access: GeneratedAccess): Promise<Pick<GeneratedReply, 'result' | 'problem'>> {
  if (access.previewOrigin === undefined) {
    return { result: undefined, problem: 'stopped' };
  }
  const gathered = await gather(first, previewReader(access.previewOrigin, access.ask));
  return gathered.kind === 'problem'
    ? { result: undefined, problem: gathered.problem }
    : { result: asResult(gathered, 'served', undefined), problem: undefined };
}

async function robotsReply(model: SiteModel, access: GeneratedAccess): Promise<GeneratedReply> {
  const robots = describeRobots(model);
  const active = robots.sources[0];
  if (robots.view.kind !== 'generated' || active === undefined) {
    return NO_GENERATED;
  }
  const first = servedPath(model, 'robots.txt');
  const shared = { lastBuild: await lastBuild(model, first, gatherRobots), running: access.previewOrigin !== undefined, routes: [], noindex: [] };
  if (active.kind === 'endpoint' || active.kind === 'emdash') {
    return { ...shared, ...(await served(first, gatherRobots, access)), served: true, buildable: access.canBuild };
  }
  const fromConfig = robots.view.from === 'config' ? robots.view.text : undefined;
  const result: GeneratedResult | undefined =
    fromConfig === undefined
      ? undefined
      : { origin: 'preview', accuracy: 'exact', files: [{ path: first, text: fromConfig }], filesSkipped: 0, madeAtMs: undefined };
  return { ...shared, result, problem: undefined, served: false, buildable: access.canBuild };
}

async function sitemapReply(model: SiteModel, access: GeneratedAccess): Promise<GeneratedReply> {
  const sitemap = describeSitemap(model, undefined);
  const view = sitemap.view;
  if (view.kind !== 'integration' && view.kind !== 'generated') {
    return NO_GENERATED;
  }
  const running = access.previewOrigin !== undefined;
  const routes = await readRoutes(model, access.previewOrigin === undefined ? undefined : { origin: access.previewOrigin, ask: access.ask });
  const name = sitemap.served[0] ?? 'sitemap.xml';
  const first = servedPath(model, name);
  const shared = { lastBuild: await lastBuild(model, first, gatherSitemap), running, routes, noindex: noindexPages(model) };
  if (view.kind === 'integration') {
    return { ...shared, result: undefined, problem: undefined, served: false, buildable: access.canBuild };
  }
  const active = sitemap.sources.find((source) => source.kind !== 'redirect' && source.kind !== 'build-script');
  if (active?.kind === 'endpoint' || active?.kind === 'emdash') {
    const emdashFirst = active.kind === 'emdash' ? servedPath(model, 'sitemap.xml') : first;
    return { ...shared, ...(await served(emdashFirst, gatherSitemap, access)), served: true, buildable: access.canBuild };
  }
  const text = previewXml(model);
  const result: GeneratedResult | undefined =
    text === undefined ? undefined : { origin: 'preview', accuracy: 'approximate', files: [{ path: first, text }], filesSkipped: 0, madeAtMs: undefined };
  return { ...shared, result, problem: undefined, served: false, buildable: access.canBuild };
}

export function readGenerated(model: SiteModel, target: SeoTarget, access: GeneratedAccess): Promise<GeneratedReply> {
  return target === 'robots' ? robotsReply(model, access) : sitemapReply(model, access);
}
