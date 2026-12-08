import { markdownHTML, parseMarkdown } from '../markdownRead';

export function pastedMarkdownHTML(markdown: string): string {
  return markdownHTML(parseMarkdown(markdown, { extensions: 'gfm' }));
}
