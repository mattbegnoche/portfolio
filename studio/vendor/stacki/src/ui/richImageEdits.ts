import { assert } from '../../shared/core/assert';
import { ASTRO_IMAGE_ATTRIBUTE, astroImageData, parseAstroImageData, type AstroImageProp } from '../../shared/page/markdownAstro';

export const IMAGE_EDIT_LIMITS = {
  textCharsMax: 2_000,
} as const;

export interface ImageFacts {
  readonly alt: string;
  readonly title: string;
  readonly href: string;
  readonly caption: string;
  readonly astro: readonly AstroImageProp[] | undefined;
}

export function imageFacts(image: HTMLImageElement): ImageFacts {
  const link = linkAround(image);
  const figure = figureAround(image);
  const data = image.getAttribute(ASTRO_IMAGE_ATTRIBUTE);
  return {
    alt: image.getAttribute('alt') ?? '',
    title: image.getAttribute('title') ?? '',
    href: link?.getAttribute('href') ?? '',
    caption: figure?.querySelector('figcaption')?.textContent ?? '',
    astro: data === null ? undefined : (parseAstroImageData(data)?.props ?? []),
  };
}

export function setImageTitle(image: HTMLImageElement, title: string): void {
  const text = title.slice(0, IMAGE_EDIT_LIMITS.textCharsMax);
  if (text === '') {
    image.removeAttribute('title');
  } else {
    image.setAttribute('title', text); // eslint-disable-line stacki/no-native-title -- the content's own Markdown title, not a tooltip of the app
  }
  assert((image.getAttribute('title') ?? '') === text, 'setImageTitle: the title is set');
}

export function setImageLink(image: HTMLImageElement, href: string): void {
  const link = linkAround(image);
  if (href === '') {
    if (link !== undefined) {
      link.replaceWith(...Array.from(link.childNodes));
    }
  } else if (link === undefined) {
    const made = image.ownerDocument.createElement('a');
    made.setAttribute('href', href);
    image.replaceWith(made);
    made.append(image);
  } else {
    link.setAttribute('href', href);
  }
  assert((linkAround(image)?.getAttribute('href') ?? '') === href, 'setImageLink: the link goes where it was asked');
}

export function setImageCaption(image: HTMLImageElement, caption: string): void {
  const document = image.ownerDocument;
  const text = caption.replace(/\s+/g, ' ').slice(0, IMAGE_EDIT_LIMITS.textCharsMax);
  const figure = figureAround(image);
  const unit = linkAround(image) ?? image;
  if (figure !== undefined) {
    if (text.trim() === '') {
      const paragraph = document.createElement('p');
      paragraph.append(unit);
      figure.replaceWith(paragraph);
    } else {
      const figcaption = figure.querySelector('figcaption') ?? figure.appendChild(document.createElement('figcaption'));
      figcaption.textContent = text;
    }
    return;
  }
  if (text.trim() === '') {
    return;
  }
  const made = document.createElement('figure');
  const figcaption = document.createElement('figcaption');
  figcaption.textContent = text;
  const block = blockAround(unit);
  if (block === undefined) {
    unit.replaceWith(made);
  } else {
    const range = document.createRange();
    range.setStartAfter(unit);
    range.setEndAfter(block.lastChild ?? block);
    const after = range.extractContents();
    block.after(made);
    if ((after.textContent ?? '').trim() !== '' || after.querySelector('img') !== null) {
      const rest = document.createElement(block.localName);
      rest.append(after);
      made.after(rest);
    }
  }
  made.append(unit, figcaption);
  if (block !== undefined && (block.textContent ?? '').trim() === '' && block.querySelector('img') === null) {
    block.remove();
  }
  assert(figureAround(image) === made, 'setImageCaption: the image is in its figure');
}

export function setImageAstro(image: HTMLImageElement, props: readonly AstroImageProp[] | undefined): void {
  if (props === undefined) {
    image.removeAttribute(ASTRO_IMAGE_ATTRIBUTE);
    return;
  }
  const current = parseAstroImageData(image.getAttribute(ASTRO_IMAGE_ATTRIBUTE) ?? '');
  image.setAttribute(ASTRO_IMAGE_ATTRIBUTE, astroImageData(current?.importName, props));
  assert(image.hasAttribute(ASTRO_IMAGE_ATTRIBUTE), 'setImageAstro: the image is an Astro image');
}

function linkAround(image: HTMLImageElement): HTMLAnchorElement | undefined {
  const parent = image.parentElement;
  return parent instanceof HTMLAnchorElement ? parent : undefined;
}

function figureAround(image: HTMLImageElement): HTMLElement | undefined {
  const figure = image.closest('figure');
  return figure instanceof HTMLElement && (figure === image.parentElement || figure === image.parentElement?.parentElement) ? figure : undefined;
}

function blockAround(unit: Element): Element | undefined {
  const block = unit.parentElement;
  return block !== null && /^(?:p|h[1-6]|div)$/.test(block.localName) && !block.hasAttribute('contenteditable') ? block : undefined;
}
