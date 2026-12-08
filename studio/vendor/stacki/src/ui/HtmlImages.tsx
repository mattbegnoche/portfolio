import { useState, type MutableRefObject } from 'react';
import { assert } from '../../shared/core/assert';
import type { Result } from '../../shared/core/result';
import { selectRichMedia } from '../../shared/page/richBlockDom';
import type { MessageKey } from '../lib/i18n/localeContext';
import { useTranslate } from '../lib/i18n/useTranslate';
import { chooseAsset, type AssetAltPick } from './assetPick';
import { reportActionToast } from './errorNotices';
import type { ImagePopoverChange } from './HtmlImagePopover';
import { setImageAstro, setImageCaption, setImageLink, setImageTitle } from './richImageEdits';
import { inCode, insertBlock } from './richTextCommands';
import {
  imageAltText,
  imageMarkup,
  markdownImageAddress,
  markdownImageURL,
  showImage,
  writtenImageAddress,
  type ImageRefusal,
  type ResolveImage,
} from './richTextImages';

export interface RichImages {
  readonly folder: string;
  readonly resolve: ResolveImage;
  readonly relOf: (address: string) => string;
}

interface ImagePlace {
  readonly top: number;
  readonly left: number;
}

export interface ImageRing {
  readonly top: number;
  readonly left: number;
  readonly width: number;
  readonly height: number;
}

export interface ImageBubble {
  readonly element: HTMLImageElement;
  readonly place: ImagePlace;
  readonly ring: ImageRing;
  readonly revision: number;
}

interface ImageEditor {
  readonly host: MutableRefObject<HTMLDivElement | undefined>;
  readonly saved: MutableRefObject<Range | undefined>;
  readonly emit: () => void;
  readonly restore: () => HTMLDivElement | undefined;
}

const REFUSALS = {
  outside: 'ui.htmlImage.outside',
  type: 'ui.htmlImage.type',
  address: 'ui.htmlImage.address',
} as const satisfies Record<ImageRefusal, MessageKey>;

const BUBBLE_INSET_PX = 8;
const BUBBLE_TOP_MIN_PX = 44;
const BUBBLE_WIDTH_PX = 300;

function bubbleFor(element: HTMLImageElement, revision = 0): ImageBubble {
  const field = element.closest('.html-field') ?? element;
  const box = field.getBoundingClientRect();
  const rect = element.getBoundingClientRect();
  const left = Math.min(Math.max(rect.left - box.left, BUBBLE_INSET_PX), Math.max(box.width - BUBBLE_WIDTH_PX - BUBBLE_INSET_PX, BUBBLE_INSET_PX));
  const top = Math.max(rect.bottom - box.top + BUBBLE_INSET_PX, BUBBLE_TOP_MIN_PX);
  const ring = { top: rect.top - box.top, left: rect.left - box.left, width: rect.width, height: rect.height };
  return { element, place: { top, left }, ring, revision };
}

interface Picked {
  readonly address: string;
  readonly alt: string | undefined;
}

export function useHtmlImages(editor: ImageEditor, images: RichImages | undefined) {
  const translate = useTranslate();
  const [bubble, setBubble] = useState<ImageBubble>();

  const choose = (current: string, onPicked: (picked: Picked) => void): void => {
    assert(images !== undefined, 'An image is chosen only where the field holds images');
    const take = (checked: Result<string, ImageRefusal>, alt: string | undefined): void => {
      if (checked.ok) {
        onPicked({ address: checked.value, alt });
      } else {
        reportActionToast(translate(REFUSALS[checked.error]), 'error', []);
      }
    };
    const pickFile = (rel: string, alt?: string): void => take(markdownImageAddress(rel, images.folder), alt);
    const pickURL = (url: string, alt?: string): void => take(markdownImageURL(url), alt);
    void chooseAsset(
      {
        mediaKind: 'image',
        current,
        presentation: 'overlay',
        onPick: (rel) => pickFile(rel),
        onPickURL: (url) => pickURL(url),
        onPickWithAlt: (pick: AssetAltPick, alt: string) => (pick.kind === 'url' ? pickURL(pick.url, alt) : pickFile(pick.rel, alt)),
      },
      { bypass: false, target: undefined },
    );
  };

  const insert = (): void => {
    if (editor.host.current === undefined) {
      return;
    }
    choose('', ({ address, alt }) => {
      assert(images !== undefined, 'An image is placed only where the field holds images');
      const had = editor.saved.current !== undefined;
      const element = editor.restore();
      if (element === undefined) {
        return;
      }
      if (element.ownerDocument.activeElement !== element) {
        reportActionToast(translate('ui.htmlImage.unplaced'), 'error', []);
        return;
      }
      if (!had) {
        const selection = element.ownerDocument.getSelection();
        selection?.selectAllChildren(element);
        selection?.collapseToEnd();
      }
      const before = new Set(element.querySelectorAll('img'));
      const markup = imageMarkup({ address, alt: alt ?? '' }, images.resolve, element.ownerDocument);
      if (inCode(element)) {
        const paragraph = element.ownerDocument.createElement('p');
        paragraph.innerHTML = markup;
        insertBlock(element, paragraph);
      } else {
        element.ownerDocument.execCommand('insertHTML', false, markup);
      }
      const added = [...element.querySelectorAll('img')].find((image) => !before.has(image));
      if (added === undefined) {
        reportActionToast(translate('ui.htmlImage.unplaced'), 'error', []);
        return;
      }
      assert(element.contains(added), 'The placed image is in the text');
      editor.emit();
      setBubble(bubbleFor(added));
    });
  };

  const replace = (target: ImageBubble): void => {
    assert(images !== undefined, 'An image is replaced only where the field holds images');
    choose(images.relOf(writtenImageAddress(target.element)), ({ address, alt }) => {
      const { element } = target;
      if (editor.host.current?.contains(element) !== true) {
        return;
      }
      element.removeAttribute('data-stacki-src');
      element.setAttribute('src', address);
      if (alt !== undefined) {
        element.setAttribute('alt', imageAltText(alt));
      }
      showImage(element, images.resolve);
      editor.emit();
      setBubble(bubbleFor(element));
    });
  };

  const change = (target: ImageBubble, edit: ImagePopoverChange): void => {
    const { element } = target;
    if (editor.host.current?.contains(element) !== true) {
      return;
    }
    if (edit.alt !== undefined) {
      element.setAttribute('alt', imageAltText(edit.alt));
    }
    if (edit.title !== undefined) {
      setImageTitle(element, edit.title);
    }
    if (edit.href !== undefined) {
      setImageLink(element, edit.href.trim());
    }
    if (edit.caption !== undefined) {
      setImageCaption(element, edit.caption);
    }
    if (edit.astro !== undefined) {
      setImageAstro(element, edit.astro === 'markdown' ? undefined : edit.astro);
    }
    editor.emit();
    setBubble(bubbleFor(element, target.revision + 1));
  };

  const remove = (target: ImageBubble): void => {
    setBubble(undefined);
    const element = editor.host.current;
    if (element === undefined || !element.contains(target.element)) {
      return;
    }
    element.focus();
    selectRichMedia(target.element);
    element.ownerDocument.execCommand('delete');
    if (element.contains(target.element)) {
      target.element.remove();
    }
    editor.emit();
  };

  const press = (target: EventTarget): void => {
    if (images !== undefined && target instanceof HTMLImageElement) {
      selectRichMedia(target);
      setBubble(bubbleFor(target));
    } else {
      setBubble(undefined);
    }
  };

  const open = bubble !== undefined && editor.host.current?.contains(bubble.element) === true ? bubble : undefined;
  return { bubble: open, insert, replace, change, remove, press, close: () => setBubble(undefined) };
}

export function HtmlImageRing(props: { readonly ring: ImageRing }) {
  const { ring } = props;
  return <div className="html-image-ring" aria-hidden="true" style={{ top: ring.top, left: ring.left, width: ring.width, height: ring.height }} />;
}
