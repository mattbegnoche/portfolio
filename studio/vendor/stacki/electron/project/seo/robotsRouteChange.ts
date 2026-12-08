import { assert } from '../../../shared/core/assert';
import { parseRobots, printRobots } from '../../../shared/properties/seo/robots/robotsDocument';
import { applyRobotsEdit, type RobotsEdit } from '../../../shared/properties/seo/robots/robotsEdits';
import {
  readRobotsRoute,
  routeOutput,
  routeSegmentLines,
  servesExactly,
  sitePathOf,
  withArrayLines,
  withoutStatement,
  withSitePath,
  type RobotsRoute,
} from './robotsRoute';

function intendedText(route: RobotsRoute, current: string, edit: RobotsEdit): string | undefined {
  const next = applyRobotsEdit(parseRobots(current), edit);
  if (!next.ok) {
    return undefined;
  }
  const printed = printRobots(next.value);
  if (route.trailing) {
    return printed.endsWith('\n') || printed.length === 0 ? printed : `${printed}\n`;
  }
  return printed.endsWith('\n') ? printed.slice(0, -1) : printed;
}

function linesOf(route: RobotsRoute, text: string): readonly string[] {
  const body = route.trailing ? text.slice(0, -1) : text;
  return body.length === 0 && route.trailing ? [] : body.split('\n');
}

function endsWith(lines: readonly string[], suffix: readonly string[]): boolean {
  return suffix.length <= lines.length && suffix.every((line, index) => lines[lines.length - suffix.length + index] === line);
}

function sitePath(url: string, site: string, old: string): string {
  const folder = new URL('./', site).href;
  if (!old.startsWith('/') && !/^[a-z]+:/i.test(old) && url.startsWith(folder)) {
    return url.slice(folder.length);
  }
  const target = new URL(url);
  return target.origin === new URL(site).origin ? `${target.pathname}${target.search}` : url;
}

function segmentAt(route: RobotsRoute, site: string | undefined, line: number): { readonly index: number; readonly first: number } | undefined {
  let first = route.arrayLines.length;
  for (const [index, lines] of routeSegmentLines(route, site).entries()) {
    if (line >= first && line < first + lines.length) {
      return { index, first };
    }
    first += lines.length;
  }
  return undefined;
}

function siteSitemapChange(route: RobotsRoute, site: string | undefined, edit: RobotsEdit): string | undefined {
  if (site === undefined || (edit.op !== 'set-sitemap' && edit.op !== 'remove-sitemap')) {
    return undefined;
  }
  const found = segmentAt(route, site, edit.line);
  const segment = found === undefined ? undefined : route.segments[found.index];
  if (found === undefined || segment?.kind !== 'site') {
    return undefined;
  }
  const lines = routeSegmentLines(route, site)[found.index] ?? [];
  const argumentsOf = segment.pushes.flatMap((push) => [...push.arguments]);
  assert(argumentsOf.length === lines.length, 'Each argument pushes one line');
  const argument = argumentsOf[edit.line - found.first];
  if (argument === undefined) {
    return undefined;
  }
  if (edit.op === 'remove-sitemap') {
    const others = lines.filter((line, index) => index !== edit.line - found.first && line.trim() !== '');
    return others.length === 0 ? withoutStatement(route, segment.statement) : undefined;
  }
  const path = sitePathOf(argument);
  return path === undefined ? undefined : withSitePath(route, path, sitePath(edit.url, site, path.getText(route.source).slice(1, -1)));
}

export function routeChange(text: string, site: string | undefined, edit: RobotsEdit): string | undefined {
  const route = readRobotsRoute(text);
  if (route === undefined) {
    return undefined;
  }
  const current = routeOutput(route, site);
  const intended = intendedText(route, current, edit);
  if (intended === undefined) {
    return undefined;
  }
  if (intended === current) {
    return text;
  }
  const wanted = linesOf(route, intended);
  const suffix = routeSegmentLines(route, site).flat();
  const next = endsWith(wanted, suffix) ? withArrayLines(route, wanted.slice(0, wanted.length - suffix.length)) : siteSitemapChange(route, site, edit);
  if (next === undefined) {
    return undefined;
  }
  if (!servesExactly(next, site, intended)) {
    console.warn('A robots.txt route change did not serve the intended file; nothing was written.');
    return undefined;
  }
  assert(next !== text, 'A change that means a different file changes the code');
  return next;
}
