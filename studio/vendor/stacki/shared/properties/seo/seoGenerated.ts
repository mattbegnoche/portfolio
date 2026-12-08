import { boolean, count, object, optional, text } from '../../core/boundary';
import { assert } from '../../core/assert';
import { SEO_LIMITS } from './seoLimits';
import { parseSeoTarget, type SeoTarget } from './seoContract';

export const GENERATED_ORIGINS = ['served', 'preview', 'built', 'last-build'] as const;
export type GeneratedOrigin = (typeof GENERATED_ORIGINS)[number];

export const GENERATED_PROBLEMS = [
  'stopped',
  'unreachable',
  'not-served',
  'too-large',
  'slow',
  'unreadable',
  'build-failed',
  'build-slow',
  'not-built',
  'cancelled',
  'busy',
] as const;
export type GeneratedProblem = (typeof GENERATED_PROBLEMS)[number];

export interface GeneratedFile {
  readonly path: string;
  readonly text: string;
}

export interface GeneratedResult {
  readonly origin: GeneratedOrigin;
  readonly accuracy: 'exact' | 'approximate';
  readonly files: readonly GeneratedFile[];
  readonly filesSkipped: number;
  readonly madeAtMs: number | undefined;
}

export interface GeneratedRoute {
  readonly file: string;
  readonly path: string;
  readonly collection: string | undefined;
  readonly paths: readonly string[] | undefined;
  readonly total: number | undefined;
}

export interface GeneratedReply {
  readonly result: GeneratedResult | undefined;
  readonly problem: GeneratedProblem | undefined;
  readonly lastBuild: GeneratedResult | undefined;
  readonly served: boolean;
  readonly running: boolean;
  readonly buildable: boolean;
  readonly routes: readonly GeneratedRoute[];
  readonly noindex: readonly string[];
}

export interface GeneratedRequest {
  readonly target: SeoTarget;
}

export const NO_GENERATED: GeneratedReply = {
  result: undefined,
  problem: undefined,
  lastBuild: undefined,
  served: false,
  running: false,
  buildable: false,
  routes: [],
  noindex: [],
};

export function parseGeneratedRequest(input: unknown): GeneratedRequest {
  return object({ target: parseSeoTarget })(input);
}

function oneOf<const T extends readonly string[]>(values: T): (input: unknown) => T[number] {
  return (input) => {
    const found = values.find((value) => value === input);
    if (found === undefined) {
      throw new Error('Unexpected value in a generated reply');
    }
    return found;
  };
}

function bounded<T>(max: number, parse: (input: unknown) => T): (input: unknown) => readonly T[] {
  return (input) => {
    if (!Array.isArray(input)) {
      throw new Error('Expected a list');
    }
    if (input.length > max) {
      throw new Error('A generated reply list is too long');
    }
    return input.map((each: unknown) => parse(each));
  };
}

function servedPath(input: unknown): string {
  const value = text(input);
  if (!value.startsWith('/') || value.length > SEO_LIMITS.pathCharsMax) {
    throw new Error('A served path starts with / and is bounded');
  }
  return value;
}

function fileText(input: unknown): string {
  const value = text(input);
  if (value.length > SEO_LIMITS.fileCharsMax) {
    throw new Error('A generated file is too large');
  }
  return value;
}

function parseFile(input: unknown): GeneratedFile {
  const value = object({ path: servedPath, text: fileText })(input);
  return { path: value.path, text: value.text };
}

export function parseGeneratedResult(input: unknown): GeneratedResult {
  const value = object({
    origin: oneOf(GENERATED_ORIGINS),
    accuracy: oneOf(['exact', 'approximate']),
    files: bounded(SEO_LIMITS.generatedFilesMax, parseFile),
    filesSkipped: count,
    madeAtMs: optional(count),
  })(input);
  const total = value.files.reduce((sum, file) => sum + file.text.length, 0);
  if (total > SEO_LIMITS.generatedCharsMax) {
    throw new Error('A generated result is too large');
  }
  if (value.files.length === 0) {
    throw new Error('A generated result holds at least one file');
  }
  return { origin: value.origin, accuracy: value.accuracy, files: value.files, filesSkipped: value.filesSkipped, madeAtMs: value.madeAtMs };
}

function parseRoute(input: unknown): GeneratedRoute {
  const value = object({
    file: text,
    path: servedPath,
    collection: optional(text),
    paths: optional(bounded(SEO_LIMITS.routePathsMax, servedPath)),
    total: optional(count),
  })(input);
  return { file: value.file, path: value.path, collection: value.collection, paths: value.paths, total: value.total };
}

export function parseGeneratedReply(input: unknown): GeneratedReply {
  const value = object({
    result: optional(parseGeneratedResult),
    problem: optional(oneOf(GENERATED_PROBLEMS)),
    lastBuild: optional(parseGeneratedResult),
    served: boolean,
    running: boolean,
    buildable: boolean,
    routes: bounded(SEO_LIMITS.routesMax, parseRoute),
    noindex: bounded(SEO_LIMITS.pagesMax, servedPath),
  })(input);
  if (value.lastBuild !== undefined) {
    assert(value.lastBuild.origin === 'last-build', 'A last build is labelled as one');
  }
  return {
    result: value.result,
    problem: value.problem,
    lastBuild: value.lastBuild,
    served: value.served,
    running: value.running,
    buildable: value.buildable,
    routes: value.routes,
    noindex: value.noindex,
  };
}
