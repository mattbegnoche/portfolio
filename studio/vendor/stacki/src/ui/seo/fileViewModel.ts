import { assert } from '../../../shared/core/assert';
import type { GeneratedFile, GeneratedResult } from '../../../shared/properties/seo/seoGenerated';
import { SEO_LIMITS } from '../../../shared/properties/seo/seoLimits';

export function shownFile(result: GeneratedResult, picked: string | undefined): GeneratedFile | undefined {
  assert(result.files.length <= SEO_LIMITS.generatedFilesMax, 'A generated result holds a bounded number of files');
  const found = picked === undefined ? undefined : result.files.find((file) => file.path === picked);
  const shown = found ?? result.files[0];
  assert(shown === undefined || result.files.includes(shown), 'The shown file is one of the result');
  return shown;
}

export function sizeBytesOf(text: string): number {
  const sizeBytes = new TextEncoder().encode(text).length;
  assert(sizeBytes >= text.length, 'UTF-8 takes at least one byte per UTF-16 unit of text');
  return sizeBytes;
}

export interface CappedText {
  readonly text: string;
  readonly linesShown: number;
  readonly linesTotal: number;
}

export function cappedText(text: string, linesMax: number = SEO_LIMITS.fileViewLinesMax): CappedText {
  assert(Number.isSafeInteger(linesMax), 'A line cap is a whole number');
  assert(linesMax > 0, 'A line cap shows at least one line');
  let linesTotal = 1;
  let cutAt: number | undefined;
  for (let at = text.indexOf('\n'); at >= 0; at = text.indexOf('\n', at + 1)) {
    if (linesTotal === linesMax && cutAt === undefined) {
      cutAt = at;
    }
    linesTotal += 1;
  }
  if (text.endsWith('\n')) {
    linesTotal -= 1;
  }
  if (cutAt === undefined || linesTotal <= linesMax) {
    return { text, linesShown: linesTotal, linesTotal };
  }
  const shown = text.slice(0, cutAt);
  assert(text.startsWith(shown), 'A capped view is a prefix of the file');
  return { text: shown, linesShown: linesMax, linesTotal };
}
