import { useMemo, useRef } from 'react';
import { assert } from '../../shared/core/assert';
import { useAstroVersion } from './useAstroVersion';
import { useAssetEntries } from './AssetField';
import { sourceCandidates } from './AssetThumb';
import HtmlField from './HtmlField';
import type { RichImages } from './HtmlImages';
import { imageEntryOf, imageResolver } from './richTextImages';
import { markdownHTML, parseMarkdown, type MarkdownReadOptions } from './markdownBlocks';
import { markdownFromHTML } from './markdownWrite';
import type { RichBody } from './RichBodyTools';
import { MARKDOWN_CAPABILITIES, type RichCapabilities } from './richTextFormat';

interface Props {
  readonly value: string;
  readonly label?: string | undefined;
  readonly extensions?: MarkdownReadOptions['extensions'] | undefined;
  readonly project?: { readonly path: string; readonly folder: string } | undefined;
  readonly capabilities?: RichCapabilities | undefined;
  readonly onChange: (value: string) => void;
}

export default function MarkdownField(props: Props) {
  return props.project === undefined ? (
    <MarkdownEditor {...props} images={undefined} astroVersion={undefined} />
  ) : (
    <ProjectMarkdownEditor {...props} project={props.project} />
  );
}

function ProjectMarkdownEditor(props: Props & { readonly project: NonNullable<Props['project']> }) {
  const { path, folder } = props.project;
  const entries = useAssetEntries(path);
  const astroVersion = useAstroVersion(path);
  const images = useMemo<RichImages>(
    () => ({
      folder,
      resolve: imageResolver(folder, entries, (entry) => sourceCandidates(entry.abs)[0]),
      relOf: (address) => imageEntryOf(address, folder, entries)?.rel ?? '',
    }),
    [folder, entries],
  );
  return <MarkdownEditor {...props} images={images} astroVersion={astroVersion} />;
}

function MarkdownEditor({
  value,
  label,
  extensions = 'commonmark',
  images,
  capabilities = MARKDOWN_CAPABILITIES,
  astroVersion,
  project,
  onChange,
}: Props & { readonly images: RichImages | undefined; readonly astroVersion: string | undefined }) {
  const format = capabilities.format === 'mdx' ? 'mdx' : 'md';
  const parsed = useMemo(() => parseMarkdown(value, { extensions, format }), [value, extensions, format]);
  const scope = useMemo(
    () => ({ gfm: extensions === 'gfm' && capabilities.format !== 'mdoc', mdx: capabilities.features.has('component'), astroVersion }),
    [extensions, capabilities, astroVersion],
  );
  const emitted = useRef<{ readonly markdown: string; readonly html: string }>();
  const own = emitted.current?.markdown === value ? emitted.current.html : undefined;
  const html = own ?? markdownHTML(parsed);
  assert(value === '' || html !== '' || parsed.blocks.length === 0, 'A body with blocks shows them');
  const folder = project?.folder;
  const body = useMemo<RichBody>(() => ({ capabilities, folder }), [capabilities, folder]);
  return (
    <HtmlField
      value={html}
      label={label}
      images={images}
      pasteAs="markdown"
      body={body}
      markdown={scope}
      onChange={(next) => {
        const markdown = markdownFromHTML(next, parsed, document);
        emitted.current = { markdown, html: next };
        if (markdown !== value) {
          onChange(markdown);
        }
      }}
    />
  );
}
