import { useCallback, useMemo, useRef, useState } from 'react';
import { assert } from '../../shared/core/assert';
import type { PreparedImages } from '../../shared/ipc/pasteImagePrepare';
import type { settlePendingImage } from '../../shared/page/paste/pendingImages';
import type { RichPasteTarget } from '../../shared/page/richPaste';
import type { PasteImageUse } from '../../shared/properties/pasteImport';
import type { Translator } from '../lib/i18n/localeContext';
import { sourceCandidates } from './AssetThumb';
import { useAssetEntries } from './AssetField';
import { assetValueFor } from './assetPath';
import type { RichImages } from './HtmlImages';
import { pastedMarkdownHTML } from '../../shared/page/paste/pasteMarkdown';
import { reportPastedImagesFailed, savePastedImages } from './pastedImages';
import { usePasteImportProject } from './pasteImportSlot';
import { imageEntryOf, imageResolver, markdownImageAddress, showWrittenImage, type ResolveImage } from './richTextImages';

export type PasteAs = 'html' | 'markdown' | 'portable';

interface ImagePlan {
  readonly use: PasteImageUse;
  readonly address: (path: string) => string | undefined;
  readonly keep: (address: string) => string | undefined;
}

export interface FieldPaste {
  readonly pasteAs: PasteAs | undefined;
  readonly plan: ImagePlan | undefined;
  readonly keep: (address: string) => string | undefined;
  readonly resolve: ResolveImage | undefined;
  readonly use: () => void;
  readonly session: (host: Element) => () => boolean;
  readonly reset: () => void;
}

export function useFieldPaste(field: {
  readonly value: string;
  readonly images: RichImages | undefined;
  readonly pasteAs: PasteAs | undefined;
  readonly media: boolean;
}): FieldPaste {
  const { images, pasteAs, media } = field;
  const project = usePasteImportProject();
  const [used, setUsed] = useState(false);
  const plain = images === undefined && (pasteAs === undefined || pasteAs === 'html');
  const entries = useAssetEntries(plain && (used || /<img\b/i.test(field.value)) ? project : undefined);
  const resolve = useMemo(
    () =>
      images !== undefined
        ? images.resolve
        : plain && project !== undefined
          ? imageResolver('', entries, (entry) => sourceCandidates(entry.abs)[0])
          : undefined,
    [images, plain, project, entries],
  );
  const generation = useRef(0);
  const use = useCallback(() => setUsed(true), []);
  const reset = useCallback(() => {
    generation.current += 1;
  }, []);
  const session = useCallback((host: Element) => {
    const begun = generation.current;
    return () => generation.current === begun && host.isConnected;
  }, []);
  const keep = (address: string): string | undefined => {
    if (pasteAs === 'portable') {
      return undefined;
    }
    if (images !== undefined) {
      return images.relOf(address) === '' ? undefined : address;
    }
    const entry = imageEntryOf(address, '', entries);
    return entry !== undefined && ((media && pasteAs === undefined) || entry.rel.startsWith('public/')) ? address : undefined;
  };
  return { pasteAs, plan: project === undefined ? undefined : planOf({ images, pasteAs, media, keep }), keep, resolve, use, session, reset };
}

function planOf(field: {
  readonly images: RichImages | undefined;
  readonly pasteAs: PasteAs | undefined;
  readonly media: boolean;
  readonly keep: ImagePlan['keep'];
}): ImagePlan | undefined {
  const { images, pasteAs, media, keep } = field;
  if (images !== undefined) {
    return {
      use: 'optimized',
      keep,
      address: (path) => {
        const written = markdownImageAddress(path, images.folder);
        return written.ok ? written.value : undefined;
      },
    };
  }
  if (pasteAs === 'markdown' || pasteAs === 'portable') {
    return undefined;
  }
  return { use: media && pasteAs === undefined ? 'optimized' : 'served', keep, address: (path) => assetValueFor(path) };
}

export function pasteSurface(pasting: FieldPaste): Pick<RichPasteTarget, 'tables' | 'markdown' | 'images' | 'markdownHTML'> {
  const portable = pasting.pasteAs === 'portable';
  return {
    tables: portable ? 'lines' : pasting.pasteAs === 'markdown' ? 'gfm' : 'html',
    markdown: pasting.pasteAs === 'markdown',
    images: portable ? undefined : { saves: pasting.plan !== undefined, keep: pasting.keep },
    markdownHTML: pastedMarkdownHTML,
  };
}

export async function bringPastedImages(job: {
  readonly pasting: FieldPaste;
  readonly prepare: (from: number) => Promise<PreparedImages>;
  readonly dropped: number;
  readonly elements: ReadonlyMap<string, HTMLImageElement | undefined>;
  readonly settle: typeof settlePendingImage;
  readonly live: () => boolean;
  readonly changed: () => void;
  readonly translate: Translator;
}): Promise<void> {
  const total = job.elements.size;
  const { plan, resolve } = job.pasting;
  if (total === 0 || plan === undefined) {
    assert(total === 0, 'A placeholder is only made where its image can be saved');
    reportPastedImagesFailed(job.dropped, job.translate);
    return;
  }
  const saved = new Map<string, string>();
  for (let from = 0; from < total && job.live();) {
    const prepared = await job.prepare(from);
    assert(prepared.next > from, 'Every batch of images moves on');
    from = prepared.next;
    if (job.live()) {
      for (const [token, path] of await savePastedImages(plan.use, prepared.images)) {
        saved.set(token, path);
      }
    }
  }
  const live = job.live();
  let failed = 0;
  for (const [token, element] of job.elements) {
    const path = saved.get(token);
    const address = path === undefined ? undefined : plan.address(path);
    failed += address === undefined || element === undefined ? 1 : 0;
    if (element !== undefined) {
      job.settle(element, address, resolve === undefined ? undefined : (image, written) => showWrittenImage(image, written, resolve));
    }
  }
  if (live) {
    job.changed();
  }
  reportPastedImagesFailed(job.dropped + (live ? failed : total), job.translate);
}
