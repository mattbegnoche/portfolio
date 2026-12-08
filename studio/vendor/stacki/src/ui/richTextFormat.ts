import { assert } from '../../shared/core/assert';

export type RichBodyFormat = 'md' | 'mdx' | 'mdoc';

export type RichFeature =
  | 'codeBlock'
  | 'html'
  | 'htmlComment'
  | 'esm'
  | 'component'
  | 'expression'
  | 'markdocTag'
  | 'customHeadingId';

export interface RichProjectFacts {
  readonly read: boolean;
  readonly mdx: boolean;
  readonly markdoc: boolean;
  readonly markdocHTML: boolean;
  readonly headingIdPlugin: boolean;
}

export const NO_PROJECT_FACTS: RichProjectFacts = { read: false, mdx: false, markdoc: false, markdocHTML: false, headingIdPlugin: false };

export interface RichCapabilities {
  readonly format: RichBodyFormat;
  readonly features: ReadonlySet<RichFeature>;
  readonly integrationMissing: boolean;
}

export const MARKDOWN_CAPABILITIES: RichCapabilities = capabilitiesFor('md', NO_PROJECT_FACTS);

const MARKDOWN_EXTENSIONS = new Set(['md', 'markdown', 'mdown', 'mkdn', 'mkd', 'mdwn']);

export function richFormatOf(file: string): RichBodyFormat | undefined {
  const extension = /\.([A-Za-z]+)$/.exec(file)?.[1]?.toLowerCase();
  if (extension === undefined) {
    return undefined;
  }
  if (extension === 'mdx') {
    return 'mdx';
  }
  if (extension === 'mdoc') {
    return 'mdoc';
  }
  return MARKDOWN_EXTENSIONS.has(extension) ? 'md' : undefined;
}

export function capabilitiesFor(format: RichBodyFormat, facts: RichProjectFacts): RichCapabilities {
  const features = new Set<RichFeature>(['codeBlock']);
  switch (format) {
    case 'md':
      features.add('html');
      features.add('htmlComment');
      break;
    case 'mdx':
      features.add('html');
      features.add('esm');
      features.add('component');
      features.add('expression');
      break;
    case 'mdoc':
      features.add('markdocTag');
      if (facts.markdocHTML) {
        features.add('html');
      }
      break;
    default: {
      const exhaustive: never = format;
      return exhaustive;
    }
  }
  if (facts.headingIdPlugin && format !== 'mdoc') {
    features.add('customHeadingId');
  }
  assert(features.has('codeBlock'), 'Every format holds code blocks');
  assert(format !== 'md' || !features.has('component'), 'Plain Markdown holds no components');
  const needed = format === 'mdx' ? facts.mdx : format === 'mdoc' ? facts.markdoc : true;
  return { format, features, integrationMissing: facts.read && !needed };
}

export function richCapabilitiesOf(file: string | undefined, facts: RichProjectFacts): RichCapabilities {
  const format = file === undefined ? undefined : richFormatOf(file);
  return format === undefined ? capabilitiesFor('md', facts) : capabilitiesFor(format, facts);
}

const ESM_LINE = /^(?:import\s+(?:[\w*{][^'"\n]*from\s*)?['"]|export\s+(?:const|let|var|function|async|class|default|\{|\*))/m;
const COMPONENT_TAG = /<[A-Z][\w.]*(?=[\s/>])/;
const HTML_COMMENT = /<!--/;
const HTML_TAG = /<\/?[a-z][a-z0-9-]*(?:\s[^<>]*)?\/?>/;
const MDX_EXPRESSION = /\{(?!%)[^{}\n]*\}/;
const MDX_COMMENT = /\{\s*\/\*/;

export type RefusedConstruct = Extract<RichFeature, 'esm' | 'component' | 'htmlComment' | 'html' | 'expression'>;

export function refusedConstruct(text: string, capabilities: RichCapabilities): RefusedConstruct | undefined {
  const prose = withoutCode(text);
  const checks: readonly (readonly [RefusedConstruct, RegExp])[] = [
    ['esm', ESM_LINE],
    ['component', COMPONENT_TAG],
    ['htmlComment', HTML_COMMENT],
    ['html', HTML_TAG],
  ];
  for (const [feature, pattern] of checks) {
    if (!capabilities.features.has(feature) && pattern.test(prose)) {
      return feature;
    }
  }
  if (capabilities.format === 'mdoc' && (MDX_COMMENT.test(prose) || MDX_EXPRESSION.test(prose))) {
    return 'expression';
  }
  return undefined;
}

function withoutCode(text: string): string {
  return text.replace(/^(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^\1[^\n]*$|$(?![\s\S]))/gm, '').replace(/(`+)[^`]*?\1/g, '');
}

const MDX_IMPORT = /from\s+['"]@astrojs\/mdx['"]/;
const MARKDOC_IMPORT = /from\s+['"]@astrojs\/markdoc['"]/;
const MARKDOC_HTML = /markdoc\s*\(\s*\{[^)]*\ballowHTML\s*:\s*true/;
const HEADING_ID_PLUGINS = /['"](?:remark-heading-id|remark-custom-heading-id|rehype-slug-custom-id|remark-heading-attrs|remark-attributes)['"]/;

export function projectFactsFrom(configText: string): RichProjectFacts {
  return {
    read: true,
    mdx: MDX_IMPORT.test(configText),
    markdoc: MARKDOC_IMPORT.test(configText),
    markdocHTML: MARKDOC_HTML.test(configText),
    headingIdPlugin: HEADING_ID_PLUGINS.test(configText),
  };
}
