import { assert } from '../../shared/core/assert';

export const BLOCK_SIZE_LIMITS = {
  blocksMax: 200,
  heightPxMax: 4_000,
} as const;

interface Sheet {
  readonly name: string;
  readonly sheet: CSSStyleSheet;
}

const sheets = new WeakMap<HTMLElement, Sheet>();
let named = 0;

export function blockSizeRules(name: string, covered: ReadonlyMap<number, number | undefined>): string {
  assert(/^[\w-]+$/.test(name), 'A body is named by a plain word');
  const rules: string[] = [];
  for (const [index, heightPx] of [...covered].slice(0, BLOCK_SIZE_LIMITS.blocksMax)) {
    assert(Number.isSafeInteger(index), 'A block is placed by a whole index');
    assert(index >= 0, 'A block index is not negative');
    const height = heightPx === undefined ? '' : ` height: ${String(Math.min(Math.max(0, Math.ceil(heightPx)), BLOCK_SIZE_LIMITS.heightPxMax))}px;`;
    rules.push(`[data-rich-body="${name}"] > :nth-child(${String(index + 1)}) { visibility: hidden;${height} overflow: hidden; box-sizing: border-box; }`);
  }
  return rules.join('\n');
}

export function sizeCoveredBlocks(host: HTMLElement, heights: ReadonlyMap<number, number | undefined>): void {
  const view = host.ownerDocument.defaultView;
  if (view === null || typeof view.CSSStyleSheet !== 'function' || !('replaceSync' in view.CSSStyleSheet.prototype)) {
    return;
  }
  if (!Array.isArray(view.document.adoptedStyleSheets)) {
    return;
  }
  let own = sheets.get(host);
  if (own === undefined) {
    named += 1;
    own = { name: `b${String(named)}`, sheet: new view.CSSStyleSheet() };
    sheets.set(host, own);
    host.setAttribute('data-rich-body', own.name);
    const target = view.document;
    target.adoptedStyleSheets = [...target.adoptedStyleSheets, own.sheet];
  }
  own.sheet.replaceSync(blockSizeRules(own.name, heights));
}

export function unsizeCoveredBlocks(host: HTMLElement): void {
  const own = sheets.get(host);
  if (own === undefined) {
    return;
  }
  const target = host.ownerDocument;
  target.adoptedStyleSheets = target.adoptedStyleSheets.filter((sheet) => sheet !== own.sheet);
  sheets.delete(host);
}
