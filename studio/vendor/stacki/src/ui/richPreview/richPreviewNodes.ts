
export const RICH_PREVIEW_LIMITS = {
  inputCharsMax: 16_384,
  nodesMax: 1024,
  depthMax: 16,
  plainCharsMax: 1000,
} as const satisfies Record<string, number>;

export type PreviewMark = 'italic' | 'bold' | 'underline' | 'strike' | 'code' | 'sup' | 'sub' | 'link';

export type PreviewNode =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'mark'; readonly mark: PreviewMark; readonly children: readonly PreviewNode[] }
  | { readonly kind: 'break' }
  | { readonly kind: 'image'; readonly alt: string }
  | { readonly kind: 'chip'; readonly name: string };

export interface RichPreviewModel {
  readonly nodes: readonly PreviewNode[];
  readonly plain: string;
  readonly clipped: boolean;
}
