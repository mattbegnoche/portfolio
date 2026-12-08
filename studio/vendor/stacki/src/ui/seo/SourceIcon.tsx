import type { ComponentType } from 'react';
import type { SeoSource, SeoSourceKind } from '../../../shared/properties/seo/seoContract';
import { CodeIcon, FileIcon, LinkIcon, PlugIcon, TerminalIcon } from '../Icons';

const ICONS: Readonly<Record<SeoSourceKind, ComponentType<{ readonly size?: number }>>> = {
  'public-file': FileIcon,
  endpoint: CodeIcon,
  integration: PlugIcon,
  emdash: CodeIcon,
  'build-script': TerminalIcon,
  redirect: LinkIcon,
};

export function SourceIcon({ source }: { readonly source: SeoSource }) {
  const Icon = ICONS[source.kind];
  return <Icon size={14} />;
}
