export function rowElement(key: string): HTMLElement | undefined {
  return document.querySelector<HTMLElement>(`.fm-manager [data-row-key="${CSS.escape(key)}"]`) ?? undefined;
}
