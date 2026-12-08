import { assert } from '../../../shared/core/assert';
import { err, ok, type Result } from '../../../shared/core/result';
import type { SeoError } from '../../../shared/properties/seo/seoContract';
import { SEO_LIMITS } from '../../../shared/properties/seo/seoLimits';
import { parseRobots, printRobots } from '../../../shared/properties/seo/robots/robotsDocument';
import { applyRobotsEdit, type RobotsEdit } from '../../../shared/properties/seo/robots/robotsEdits';
import type { SitemapEdit } from '../../../shared/properties/seo/sitemap/sitemapEdits';
import { changedList, parseSitemapSettings, printSitemapSettings } from '../../../shared/properties/seo/sitemap/sitemapRules';
import { addSitemapUrls, parseSitemapFile, removeSitemapUrls, setSitemapField } from '../../../shared/properties/seo/sitemap/sitemapXml';
import type { RobotsDescription } from './robotsState';
import { routeChange } from './robotsRouteChange';
import { setConfigAddresses, setSitemapOption } from './sitemapConfigEdit';
import { editHideList, entryFor, type HideList } from './sitemapHideList';
import { defaultSettingsFile, type SitemapDescription } from './sitemapState';
import { connectStep } from './seoSetup';
import type { SiteModel } from './siteModel';
import type { SeoFileChange } from './seoFiles';
import type { SeoFilePort } from './seoStore';

type Planned = Result<SeoFileChange, SeoError>;

const refused = (code: SeoError['code']): Result<never, SeoError> => err({ code });

async function edited(
  port: SeoFilePort,
  target: { readonly file: string; readonly failure: SeoError['code'] },
  change: (text: string) => string | undefined,
): Promise<Planned> {
  const { file, failure } = target;
  const before = await port.read(file);
  if (before === undefined) {
    return refused('not-found');
  }
  let after: string | undefined;
  try {
    after = change(before);
  } catch {
    return refused('unreadable');
  }
  if (after === undefined) {
    return refused(failure);
  }
  return after.length > SEO_LIMITS.fileCharsMax ? refused('too-large') : ok({ file, before, after });
}

export function planRobotsChange(port: SeoFilePort, model: SiteModel, description: RobotsDescription, edit: RobotsEdit): Promise<Planned> {
  const file = description.dataFile;
  if (file === undefined) {
    return Promise.resolve(refused('unreadable'));
  }
  if (description.view.kind === 'file' && description.view.editing === 'route') {
    return edited(port, { file, failure: 'invalid' }, (text) => routeChange(text, model.site, edit));
  }
  return edited(port, { file, failure: 'changed' }, (text) => {
    const next = applyRobotsEdit(parseRobots(text), edit);
    return next.ok ? printRobots(next.value) : undefined;
  });
}

function settingsChange(text: string, edit: SitemapEdit): string | undefined {
  const settings = parseSitemapSettings(text);
  if (edit.op === 'rules') {
    return printSitemapSettings(text, { ...settings, exclude: changedList(settings.exclude, edit.add, edit.remove) });
  }
  if (edit.op === 'addresses') {
    return printSitemapSettings(text, { ...settings, extraUrls: changedList(settings.extraUrls, edit.add, edit.remove) });
  }
  return undefined;
}

function staticChange(text: string, edit: SitemapEdit): string | undefined {
  let next: string;
  if (edit.op === 'addresses') {
    next = addSitemapUrls(removeSitemapUrls(text, new Set(edit.remove)), edit.add);
  } else if (edit.op === 'entry') {
    next = setSitemapField(text, edit.url, edit.field, edit.value);
  } else {
    return undefined;
  }
  parseSitemapFile(next);
  return next;
}

type PlannedStep = Result<readonly SeoFileChange[], SeoError>;

async function single(planned: Promise<Planned>): Promise<PlannedStep> {
  const result = await planned;
  return result.ok ? ok([result.value]) : result;
}

function listChange(port: SeoFilePort, list: HideList, edit: Extract<SitemapEdit, { readonly op: 'rules' }>): Promise<Planned> {
  if (edit.add.some((rule) => rule.endsWith('/*'))) {
    return Promise.resolve(refused('invalid'));
  }
  const add = edit.add.map((path) => entryFor(list.entries, path));
  assert(add.length === edit.add.length, 'Each hidden page is one entry');
  return edited(port, { file: list.file, failure: 'unusual-config' }, (text) => editHideList(text, list.file, { name: list.name, add, remove: edit.remove }));
}

async function connectedChange(port: SeoFilePort, model: SiteModel, description: SitemapDescription, edit: SitemapEdit): Promise<PlannedStep> {
  const config = model.configFile;
  if (config === undefined || !description.setups.includes('sitemap-connect')) {
    return refused('unusual-config');
  }
  const before = await port.read(config);
  if (before === undefined) {
    return refused('not-found');
  }
  const connected = await connectStep(port, model, config, { before, text: before });
  if (!connected.ok) {
    return connected;
  }
  const settingsFile = defaultSettingsFile(model);
  const created = connected.value.changes.find((change) => change.file === settingsFile);
  const existing = created === undefined ? await port.read(settingsFile) : created.after;
  if (existing === undefined) {
    return refused('unusual-config');
  }
  let after: string | undefined;
  try {
    after = settingsChange(existing, edit);
  } catch {
    return refused('unreadable');
  }
  if (after === undefined) {
    return refused('invalid');
  }
  const settings: SeoFileChange = { file: settingsFile, before: created === undefined ? existing : undefined, after };
  const rest = connected.value.changes.filter((change) => change.file !== settingsFile);
  assert(
    rest.every((change) => change.file === config),
    'Connecting changes only the config beside the settings',
  );
  return ok([settings, ...rest]);
}

export async function planSitemapChange(port: SeoFilePort, model: SiteModel, description: SitemapDescription, edit: SitemapEdit): Promise<PlannedStep> {
  const view = description.view;
  if (view.kind === 'file') {
    return single(edited(port, { file: view.file, failure: 'invalid' }, (text) => staticChange(text, edit)));
  }
  if (view.kind !== 'integration') {
    return refused('unreadable');
  }
  const settings = description.settingsFile;
  const inSettings = (edit.op === 'rules' && view.exclude === 'ready') || (edit.op === 'addresses' && view.extra === 'settings');
  if (inSettings && settings !== undefined) {
    return single(edited(port, { file: settings, failure: 'invalid' }, (text) => settingsChange(text, edit)));
  }
  if (edit.op === 'rules' && view.exclude === 'list' && description.hideList !== undefined) {
    return single(listChange(port, description.hideList, edit));
  }
  const connects = (edit.op === 'rules' && view.exclude === 'connectable') || (edit.op === 'addresses' && view.extra === 'none');
  if (connects) {
    return connectedChange(port, model, description, edit);
  }
  const config = model.configFile;
  if (config === undefined) {
    return refused('not-found');
  }
  if (edit.op === 'option') {
    return single(edited(port, { file: config, failure: 'unusual-config' }, (text) => setSitemapOption(text, edit.name, edit.value)));
  }
  if (edit.op === 'addresses' && view.extra === 'config') {
    return single(edited(port, { file: config, failure: 'unusual-config' }, (text) => setConfigAddresses(text, edit.add, edit.remove)));
  }
  return refused('unusual-config');
}
