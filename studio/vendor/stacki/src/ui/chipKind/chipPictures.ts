
import { assert } from '../../../shared/core/assert';
import type { WireAssetEntry } from '../../../shared/ipc/ipcResults';
import { resolveAssetImport } from '../../ipc/assetBridge';
import { sourceCandidates } from '../AssetThumb';
import { THUMBNAIL_EXT, thumbnailAddress } from '../assetThumbnails';
import { IMPORT_PICTURE_ROWS_MAX, importPictureKey, pictureEntryOf } from '../importedImagePicture';
import type { ChipValueListener } from './chipKindDecorator';
import { CHIP_PICTURE_ATTRIBUTE, CHIP_PICTURE_PROPERTY } from './chipPictureNames';

const RESOLVED_MAX = 256;

export interface ChipPictureSite {
  readonly projectPath: string | undefined;
  readonly filePath: string | undefined;
  readonly entries: readonly WireAssetEntry[] | undefined;
}

export interface ChipPictures {
  readonly observe: ChipValueListener;
  readonly refresh: () => void;
  readonly wanted: () => boolean;
  readonly dispose: () => void;
}

interface Tracked {
  readonly spec: string;
}

function styleOf(chip: Element): CSSStyleDeclaration | undefined {
  const view = chip.ownerDocument.defaultView;
  if (view !== null && chip instanceof view.HTMLElement) {
    return chip.style;
  }
  return undefined;
}

function clearPicture(chip: Element): void {
  if (chip.hasAttribute(CHIP_PICTURE_ATTRIBUTE)) {
    chip.removeAttribute(CHIP_PICTURE_ATTRIBUTE);
    styleOf(chip)?.removeProperty(CHIP_PICTURE_PROPERTY);
  }
}

export function createChipPictures(site: () => ChipPictureSite, onWanted: () => void): ChipPictures {
  const tracked = new Map<Element, Tracked>();
  const resolved = new Map<string, Promise<string | undefined>>();
  let disposed = false;
  let asked = false;

  const resolveRel = (projectPath: string, filePath: string, spec: string): Promise<string | undefined> => {
    const key = `${filePath}\u0000${spec}`;
    const known = resolved.get(key);
    if (known !== undefined) {
      return known;
    }
    if (resolved.size >= RESOLVED_MAX) {
      resolved.clear();
    }
    const answer = resolveAssetImport(projectPath, filePath, spec).then((result) => (result.ok ? result.rel : undefined));
    resolved.set(key, answer);
    return answer;
  };

  const start = (chip: Element, spec: string): void => {
    const now = site();
    tracked.set(chip, { spec });
    if (now.projectPath === undefined || now.filePath === undefined || now.entries === undefined) {
      return;
    }
    const { projectPath, filePath, entries } = now;
    void resolveRel(projectPath, filePath, spec).then(async (rel) => {
      const entry = pictureEntryOf(entries, rel);
      if (entry === undefined || disposed || tracked.get(chip)?.spec !== spec) {
        return;
      }
      const source = sourceCandidates(entry.abs)[0];
      if (source === undefined) {
        return;
      }
      const address = await thumbnailAddress(importPictureKey(entry), source, { wanted: THUMBNAIL_EXT.test(entry.name) });
      if (disposed || tracked.get(chip)?.spec !== spec) {
        return;
      }
      const view = chip.ownerDocument.defaultView;
      if (view === null) {
        return;
      }
      const image = new view.Image();
      image.onload = () => {
        if (!disposed && tracked.get(chip)?.spec === spec && chip.isConnected) {
          chip.setAttribute(CHIP_PICTURE_ATTRIBUTE, '');
          styleOf(chip)?.setProperty(CHIP_PICTURE_PROPERTY, `url("${address}")`);
        }
      };
      image.src = address;
    });
  };

  const prune = (): void => {
    for (const chip of tracked.keys()) {
      if (!chip.isConnected) {
        tracked.delete(chip);
      }
    }
  };

  return {
    observe: (chip, value) => {
      const spec = value.kind === 'image' ? value.source : undefined;
      if (spec === undefined || spec === '') {
        if (tracked.delete(chip)) {
          clearPicture(chip);
        }
        return;
      }
      const known = tracked.get(chip);
      if (known?.spec === spec) {
        return;
      }
      if (known === undefined && tracked.size >= IMPORT_PICTURE_ROWS_MAX) {
        prune();
        if (tracked.size >= IMPORT_PICTURE_ROWS_MAX) {
          return;
        }
      }
      clearPicture(chip);
      if (!asked) {
        asked = true;
        onWanted();
      }
      start(chip, spec);
      assert(tracked.size <= IMPORT_PICTURE_ROWS_MAX, 'chipPictures: the chips with pictures are bounded');
    },
    refresh: () => {
      for (const [chip, { spec }] of [...tracked]) {
        if (chip.isConnected) {
          if (!chip.hasAttribute(CHIP_PICTURE_ATTRIBUTE)) {
            start(chip, spec);
          }
        } else {
          tracked.delete(chip);
        }
      }
    },
    wanted: () => asked,
    dispose: () => {
      disposed = true;
      for (const chip of tracked.keys()) {
        clearPicture(chip);
      }
      tracked.clear();
    },
  };
}
