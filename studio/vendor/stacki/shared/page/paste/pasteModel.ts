
export const PASTE_LIMITS = {
  sourceDepthMax: 512,
  wordListLevelsMax: 9,
  treeDepthMax: 512 + 9,
  columnSpanMax: 1_000,
  rowSpanMax: 65_534,
  addressCharsMax: 2 * 1024 * 1024,
} as const satisfies Record<string, number>;

export const PASTE_MARKS = ['strong', 'em', 's', 'u', 'sup', 'sub', 'code'] as const;
export type PasteMark = (typeof PASTE_MARKS)[number];

export type PasteImageSource =
  | { readonly kind: 'data'; readonly base64: string }
  | { readonly kind: 'file'; readonly index: number }
  | { readonly kind: 'remote'; readonly url: string }
  | { readonly kind: 'address'; readonly address: string }
  | { readonly kind: 'refused' };

export interface PasteImage {
  readonly alt: string;
  readonly source: PasteImageSource;
  readonly width: number;
  readonly height: number;
}

export type PasteInline =
  | { readonly kind: 'text'; readonly text: string; readonly marks: readonly PasteMark[]; readonly href: string | undefined }
  | { readonly kind: 'break' }
  | { readonly kind: 'image'; readonly image: PasteImage; readonly href: string | undefined };

export interface PasteItem {
  readonly blocks: readonly PasteBlock[];
  readonly task: 'open' | 'done' | undefined;
}

export type PasteAlign = 'left' | 'center' | 'right' | undefined;

export interface PasteCell {
  readonly blocks: readonly PasteBlock[];
  readonly header: boolean;
  readonly columns: number;
  readonly rows: number;
  readonly align: PasteAlign;
}

export type PasteBlock =
  | { readonly kind: 'paragraph'; readonly content: readonly PasteInline[] }
  | { readonly kind: 'heading'; readonly level: 1 | 2 | 3 | 4 | 5 | 6; readonly content: readonly PasteInline[] }
  | { readonly kind: 'list'; readonly ordered: boolean; readonly start: number; readonly items: readonly PasteItem[] }
  | { readonly kind: 'quote'; readonly blocks: readonly PasteBlock[] }
  | { readonly kind: 'code'; readonly text: string; readonly language: string | undefined }
  | { readonly kind: 'rule' }
  | { readonly kind: 'table'; readonly rows: readonly (readonly PasteCell[])[]; readonly caption: readonly PasteInline[] };

export function safePasteLink(value: string): boolean {
  const text = value.trim();
  if (/[\u0000-\u0020\u007f]/.test(text)) {
    return false;
  }
  return /^(?:https?:\/\/|mailto:|tel:|#|\/|\.\.?\/)/i.test(text);
}
