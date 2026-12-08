
let editingRoot: HTMLElement | undefined;
let stylesheet: CSSStyleSheet | undefined;

export function isCanvasTextEditing(target: unknown): boolean {
  return target instanceof Node && !!editingRoot?.contains(target);
}

export function holdTextEditing(root: HTMLElement): () => void {
  editingRoot = root;
  return () => {
    if (editingRoot === root) {
      editingRoot = undefined;
    }
  };
}

export function styleTextEditor(whiteSpace: string | undefined): void {
  if (!stylesheet) {
    stylesheet = new CSSStyleSheet();
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, stylesheet];
  }
  const preserved = whiteSpace === undefined ? '' : ` white-space: ${whiteSpace} !important;`;
  stylesheet.replaceSync(
    `[data-avb-text-editor] { outline: none !important; caret-color: auto !important;${preserved} }` +
      '[data-avb-text-editor][data-avb-text-blocks] { outline: 1px solid #0099ff !important; outline-offset: 3px !important; }' +
      '[data-avb-text-editor][data-avb-text-blocks="rich"] { outline-color: #30c158 !important; }' +
      '[data-avb-text-editor], [data-avb-text-editor] * { cursor: text !important; }' +
      'img[data-avb-paste-state="pending"] { display: inline-block !important; min-width: 160px; min-height: 90px; border-radius: 6px;' +
      ' background: rgba(127, 127, 127, 0.22) !important; color: transparent !important; content: linear-gradient(transparent, transparent) !important; animation: avb-paste-loading 1.2s ease-in-out infinite alternate; }' +
      '@keyframes avb-paste-loading { to { opacity: 0.45; } }' +
      '@media (prefers-reduced-motion: reduce) { img[data-avb-paste-state="pending"] { animation: none; } }' +
      'img[data-avb-paste-state="failed"] { display: none !important; }',
  );
}
