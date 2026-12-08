import { assert } from '../core/assert';
import { record, text } from '../core/boundary';

export const PAGE_RENDERINGS = ['static', 'server', 'unknown'] as const;
export type PageRendering = (typeof PAGE_RENDERINGS)[number];

export type RenderingMode = Exclude<PageRendering, 'unknown'>;

export type ProjectOutput = 'static' | 'server' | 'code';

export type ProjectAdapter = 'none' | 'present' | 'code';

export interface ProjectRendering {
  readonly output: ProjectOutput;
  readonly adapter: ProjectAdapter;
}

export const DEFAULT_PROJECT_RENDERING: ProjectRendering = { output: 'static', adapter: 'none' };

export function parsePageRendering(input: unknown): PageRendering {
  const value = text(input);
  const found = PAGE_RENDERINGS.find((each) => each === value);
  if (found === undefined) {
    throw new Error('Page rendering: expected static, server or unknown');
  }
  return found;
}

export function parseRenderingMode(input: unknown): RenderingMode {
  const value = parsePageRendering(input);
  if (value === 'unknown') {
    throw new Error('Page rendering: a chosen mode is static or server');
  }
  return value;
}

export function parseProjectRendering(input: unknown): ProjectRendering {
  const value = record(input);
  const output = value['output'];
  const adapter = value['adapter'];
  if (output !== 'static' && output !== 'server' && output !== 'code') {
    throw new Error('Project rendering: output is static, server or code');
  }
  if (adapter !== 'none' && adapter !== 'present' && adapter !== 'code') {
    throw new Error('Project rendering: adapter is none, present or code');
  }
  return { output, adapter };
}

export function projectDefaultMode(project: ProjectRendering): RenderingMode | undefined {
  switch (project.output) {
    case 'static':
      return 'static';
    case 'server':
      return 'server';
    case 'code':
      return undefined;
    default: {
      const exhaustive: never = project.output;
      return exhaustive;
    }
  }
}


export const RENDERING_ADAPTERS = ['netlify', 'vercel', 'cloudflare', 'node'] as const;
export type RenderingAdapter = (typeof RENDERING_ADAPTERS)[number];

export interface AdapterPackage {
  readonly packageName: string;
  readonly binding: string;
  readonly call: string;
  readonly label: string;
}

export const ADAPTER_PACKAGES: Readonly<Record<RenderingAdapter, AdapterPackage>> = {
  netlify: { packageName: '@astrojs/netlify', binding: 'netlify', call: 'netlify()', label: 'Netlify' },
  vercel: { packageName: '@astrojs/vercel', binding: 'vercel', call: 'vercel()', label: 'Vercel' },
  cloudflare: { packageName: '@astrojs/cloudflare', binding: 'cloudflare', call: 'cloudflare()', label: 'Cloudflare' },
  node: { packageName: '@astrojs/node', binding: 'node', call: "node({ mode: 'standalone' })", label: 'Node.js' },
};

export function parseRenderingAdapter(input: unknown): RenderingAdapter {
  const value = text(input);
  const found = RENDERING_ADAPTERS.find((each) => each === value);
  if (found === undefined) {
    throw new Error('Rendering adapter: unknown adapter');
  }
  return found;
}

const HOST_ADAPTERS: ReadonlyMap<string, RenderingAdapter> = new Map([
  ['netlify', 'netlify'],
  ['vercel', 'vercel'],
  ['cloudflare', 'cloudflare'],
  ['cloudflare-workers', 'cloudflare'],
]);

export function adapterForHost(provider: string | undefined): RenderingAdapter | undefined {
  return provider === undefined ? undefined : HOST_ADAPTERS.get(provider);
}

export const ADAPTER_PACKAGE_NAMES: readonly string[] = RENDERING_ADAPTERS.map((each) => ADAPTER_PACKAGES[each].packageName);


export type ModeChoice =
  | { readonly kind: 'ready' }
  | { readonly kind: 'needs-adapter' }
  | { readonly kind: 'refused'; readonly reason: RenderingRefusal };

export type RenderingRefusal =
  | 'code'
  | 'not-astro'
  | 'needs-paths'
  | 'adapter-code';

export interface PageRenderingChoices {
  readonly current: PageRendering;
  readonly static: ModeChoice;
  readonly server: ModeChoice;
}

export interface PageRenderingFacts {
  readonly name: string;
  readonly rendering: PageRendering;
  readonly hasStaticPaths: boolean;
}

const READY: ModeChoice = { kind: 'ready' };

export function renderingChoices(page: PageRenderingFacts, project: ProjectRendering): PageRenderingChoices {
  assert(page.name.length > 0, 'A page is named');
  if (!page.name.toLowerCase().endsWith('.astro')) {
    const refused: ModeChoice = { kind: 'refused', reason: 'not-astro' };
    return { current: page.rendering, static: refused, server: refused };
  }
  if (page.rendering === 'unknown') {
    const refused: ModeChoice = { kind: 'refused', reason: 'code' };
    return { current: page.rendering, static: refused, server: refused };
  }
  const dynamic = page.name.includes('[');
  let staticChoice = READY;
  if (dynamic) {
    if (!page.hasStaticPaths) {
      staticChoice = { kind: 'refused', reason: 'needs-paths' };
    }
  }
  let serverChoice = READY;
  switch (project.adapter) {
    case 'present':
      break;
    case 'none':
      serverChoice = { kind: 'needs-adapter' };
      break;
    case 'code':
      serverChoice = { kind: 'refused', reason: 'adapter-code' };
      break;
    default: {
      const exhaustive: never = project.adapter;
      return exhaustive;
    }
  }
  return {
    current: page.rendering,
    static: page.rendering === 'static' ? READY : staticChoice,
    server: page.rendering === 'server' ? READY : serverChoice,
  };
}
