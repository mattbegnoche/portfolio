import { assert } from '../../core/assert';

export type WordPicture = string | undefined;

interface Group {
  readonly picture: Picture | undefined;
  readonly skipped: boolean;
}

class Picture {
  readonly hex: string[] = [];
  private type: 'raster' | 'other' = 'other';

  mark(type: 'raster' | 'other'): void {
    this.type = type;
  }

  base64(): WordPicture {
    return this.type === 'raster' ? base64OfHex(this.hex.join('')) : undefined;
  }
}

const SKIPPED_DESTINATIONS: ReadonlySet<string> = new Set(['nonshppict', 'listpicture', 'header', 'headerl', 'headerr', 'footer', 'footerl', 'footerr']);

export function wordPictures(rtf: string): readonly WordPicture[] {
  if (!rtf.startsWith('{\\rtf')) {
    return [];
  }
  const pictures: WordPicture[] = [];
  const stack: Group[] = [];
  const token = /[{}]|\\([a-z]+)(-?\d+)? ?|\\'[0-9a-fA-F]{2}|\\[^a-z]|[^{}\\]+/gy;
  while (token.lastIndex < rtf.length) {
    const from = token.lastIndex;
    const match = token.exec(rtf);
    if (match === null) {
      break;
    }
    assert(token.lastIndex > from, 'The scan always moves forward, which is what ends it');
    const [read, word, parameter] = match;
    const top = stack.at(-1);
    if (read === '{') {
      stack.push({ picture: undefined, skipped: top?.skipped === true });
    } else if (read === '}') {
      stack.pop();
      if (top?.picture !== undefined && !top.skipped) {
        pictures.push(top.picture.base64());
      }
    } else if (word !== undefined) {
      if (word === 'bin') {
        token.lastIndex += Math.max(0, Number(parameter ?? 0));
        top?.picture?.mark('other');
      } else if (top !== undefined) {
        const next = controlWord(top, word);
        if (next !== top) {
          stack.splice(-1, 1, next);
        }
      }
    } else if (top?.picture !== undefined && !read.startsWith('\\')) {
      top.picture.hex.push(read);
    }
  }
  assert(pictures.length <= rtf.length, 'Each picture took at least one character of the RTF');
  return pictures;
}

function controlWord(group: Group, word: string): Group {
  let next = group;
  if (word === 'pict' && group.picture === undefined) {
    next = { picture: new Picture(), skipped: group.skipped };
  } else if (SKIPPED_DESTINATIONS.has(word)) {
    next = { picture: undefined, skipped: true };
  } else if (word === 'pngblip' || word === 'jpegblip') {
    group.picture?.mark('raster');
  }
  assert(next.skipped || !group.skipped, 'Nothing inside a skipped group is counted again');
  return next;
}

function base64OfHex(text: string): string | undefined {
  const hex = text.replace(/\s+/g, '');
  if (hex.length === 0 || hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) {
    return undefined;
  }
  const parts: string[] = [];
  const sliceHex = 3 * 2 * 4_096;
  for (let start = 0; start < hex.length; start += sliceHex) {
    let bytes = '';
    for (let at = start; at < Math.min(start + sliceHex, hex.length); at += 2) {
      bytes += String.fromCharCode(Number.parseInt(hex.slice(at, at + 2), 16));
    }
    parts.push(btoa(bytes));
  }
  const encoded = parts.join('');
  assert(encoded.length === Math.ceil(hex.length / 2 / 3) * 4, 'The slices join into one base64 text');
  return encoded;
}
