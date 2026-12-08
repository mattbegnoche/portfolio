import { assert } from '../../shared/core/assert';
import { preparePastedImages } from '../../shared/ipc/pasteImagePrepare';
import { PASTE_ATTRIBUTE, PASTE_STATE_ATTRIBUTE, pendingImageElement, settlePendingImage, withoutPendingImages } from '../../shared/page/paste/pendingImages';
import type { RichPasteOutcome } from '../../shared/page/richPaste';
import type { PasteImportImage } from '../../shared/properties/pasteImport';
import { parseRichImageReply } from '../../shared/properties/canvasText';

const ANSWER_MS_MAX = 60_000;

export const HELD_IMAGE_ATTRIBUTE = 'data-stacki-pending';

const waiting = new Map<string, (address: string | undefined) => void>();
const clocks = new Map<string, ReturnType<typeof setTimeout>>();

export function receiveRichImage(input: unknown): boolean {
  const reply = parseRichImageReply(input);
  if (reply === undefined) {
    return false;
  }
  waiting.get(reply.token)?.(reply.address);
  return true;
}

export interface FrameImagePaste {
  readonly take: (outcome: RichPasteOutcome, files: readonly File[]) => void;
  readonly pending: () => boolean;
  readonly settled: () => Promise<ReadonlyMap<string, string | undefined>>;
}

export function createFrameImagePaste(
  container: HTMLElement,
  host: {
    readonly send: (images: readonly PasteImportImage[], dropped: number) => void;
    readonly changed: () => void;
  },
): FrameImagePaste {
  const answers = new Map<string, Promise<string | undefined>>();
  let open = 0;
  const expect = (token: string, element: HTMLImageElement | undefined) => {
    assert(!waiting.has(token), 'An image is waited on once');
    open += 1;
    answers.set(
      token,
      new Promise((resolve) => {
        const done = (address: string | undefined) => {
          if (!waiting.delete(token)) {
            return;
          }
          clearTimeout(clocks.get(token));
          clocks.delete(token);
          open -= 1;
          if (element !== undefined) {
            settlePendingImage(element, address);
            if (container.contains(element)) {
              host.changed();
            }
          }
          resolve(address);
        };
        waiting.set(token, done);
      }),
    );
  };
  const sendInBatches = async (outcome: RichPasteOutcome, files: readonly File[]): Promise<void> => {
    let dropped = outcome.dropped;
    for (let from = 0; from < outcome.pending.length;) {
      const prepared = await preparePastedImages(outcome.pending, files, from);
      assert(prepared.next > from, 'Every batch of images moves on');
      from = prepared.next;
      prepared.refused.forEach((token) => waiting.get(token)?.(undefined));
      for (const { token } of prepared.images) {
        clocks.set(
          token,
          setTimeout(() => waiting.get(token)?.(undefined), ANSWER_MS_MAX),
        );
      }
      host.send(prepared.images, dropped + prepared.refused.length);
      dropped = 0;
      await Promise.all(prepared.images.map(async ({ token }) => answers.get(token)));
    }
    if (dropped > 0) {
      host.send([], dropped);
    }
  };
  return {
    take: (outcome, files) => {
      for (const { token } of outcome.pending) {
        expect(token, pendingImageElement(container, token));
      }
      void sendInBatches(outcome, files);
    },
    pending: () => open > 0,
    settled: async () => new Map(await Promise.all(Array.from(answers, async ([token, answer]) => [token, await answer] as const))),
  };
}

export function holdPendingImages(root: Element): void {
  for (const image of Array.from(root.querySelectorAll(`img[${PASTE_STATE_ATTRIBUTE}="pending"]`))) {
    image.setAttribute(HELD_IMAGE_ATTRIBUTE, image.getAttribute(PASTE_ATTRIBUTE) ?? '');
    image.removeAttribute(PASTE_ATTRIBUTE);
    image.removeAttribute(PASTE_STATE_ATTRIBUTE);
    image.removeAttribute('width');
    image.removeAttribute('height');
  }
}

export function filledImages(html: string, addresses: ReadonlyMap<string, string | undefined>): string {
  const holder = document.createElement('template');
  holder.innerHTML = html;
  const root = holder.content.ownerDocument.createElement('div');
  root.append(holder.content);
  for (const image of Array.from(root.querySelectorAll(`img[${HELD_IMAGE_ATTRIBUTE}]`))) {
    const token = image.getAttribute(HELD_IMAGE_ATTRIBUTE) ?? '';
    image.removeAttribute(HELD_IMAGE_ATTRIBUTE);
    image.setAttribute(PASTE_ATTRIBUTE, token);
    image.setAttribute(PASTE_STATE_ATTRIBUTE, 'pending');
    settlePendingImage(image, addresses.get(token));
  }
  withoutPendingImages(root);
  return root.innerHTML;
}
