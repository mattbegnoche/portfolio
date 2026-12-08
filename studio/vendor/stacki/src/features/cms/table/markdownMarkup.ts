import { assert } from '../../../../shared/core/assert';
import { TABLE_LIMITS } from './tableLimits';

export const MARKDOWN_MARKUP_LIMITS = {
  linesMax: 64,
} as const satisfies Record<string, number>;

const BLOCK_MARKER = /^ {0,3}(?:#{1,6}[ \t]+|>[ \t]?|[-*+][ \t]+|\d{1,9}[.)][ \t]+)/;
const CODE_SPAN = /`([^`\n]{1,500})`/g;
const IMAGE = /!\[([^\]\n]{0,300})\]\(([^()\s]{1,1000})(?:[ \t]+"[^"\n]{0,300}")?\)/g;
const LINK = /\[([^\]\n]{1,300})\]\(([^()\s]{1,1000})(?:[ \t]+"[^"\n]{0,300}")?\)/g;
const BOLD_STARS = /\*\*([^\s*](?:[^*\n]{0,500}?[^\s*])?)\*\*/g;
const BOLD_UNDERSCORES = /(^|[^\w])__([^\s_](?:[^_\n]{0,500}?[^\s_])?)__(?!\w)/g;
const ITALIC_STAR = /\*([^\s*](?:[^*\n]{0,500}?[^\s*])?)\*/g;
const ITALIC_UNDERSCORE = /(^|[^\w])_([^\s_](?:[^_\n]{0,500}?[^\s_])?)_(?!\w)/g;
const STRIKE = /~~([^\s~](?:[^~\n]{0,500}?[^\s~])?)~~/g;

export function markdownMarkup(markdown: string): string {
  const source = markdown.slice(0, TABLE_LIMITS.previewSourceCharsMax);
  const lines = source.split('\n', MARKDOWN_MARKUP_LIMITS.linesMax);
  assert(lines.length <= MARKDOWN_MARKUP_LIMITS.linesMax, 'markdownMarkup: a bounded number of lines is read');
  const parts: string[] = [];
  let blockEnded = false;
  for (const line of lines) {
    if (line.trim() === '') {
      blockEnded = parts.length > 0;
      continue;
    }
    const marker = BLOCK_MARKER.exec(line);
    const words = inlineMarkup(marker === null ? line.trim() : line.slice(marker[0].length).trim());
    if (parts.length === 0) {
      parts.push(words);
    } else if (blockEnded || marker !== null) {
      parts.push(`<br>${words}`);
    } else {
      parts.push(` ${words}`);
    }
    blockEnded = false;
  }
  return parts.join('');
}

function inlineMarkup(line: string): string {
  const pieces: string[] = [];
  let at = 0;
  for (const match of line.matchAll(CODE_SPAN)) {
    pieces.push(emphasisMarkup(line.slice(at, match.index)), `<code>${escapeText(match[1] ?? '')}</code>`);
    at = match.index + match[0].length;
  }
  assert(at <= line.length, 'inlineMarkup: the code spans lie inside the line');
  pieces.push(emphasisMarkup(line.slice(at)));
  return pieces.join('');
}

function emphasisMarkup(words: string): string {
  return words
    .replace(IMAGE, (_whole, alt: string) => `<img alt="${escapeAttribute(alt)}">`)
    .replace(LINK, (_whole, text: string, href: string) => `<a href="${escapeAttribute(href)}">${text}</a>`)
    .replace(BOLD_STARS, '<strong>$1</strong>')
    .replace(BOLD_UNDERSCORES, '$1<strong>$2</strong>')
    .replace(ITALIC_STAR, '<em>$1</em>')
    .replace(ITALIC_UNDERSCORE, '$1<em>$2</em>')
    .replace(STRIKE, '<s>$1</s>');
}

function escapeText(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeAttribute(text: string): string {
  return escapeText(text).replace(/"/g, '&quot;').replace(/\*/g, '&#42;').replace(/_/g, '&#95;').replace(/~/g, '&#126;');
}
