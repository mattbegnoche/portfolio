import { assert } from '../../../../shared/core/assert';
import type { AssetRequest } from '../../../ui/assetPick';

export type AssetSwitchOrigin = 'row' | 'menu';

export function assetSwitchPresentation(mediaKind: AssetRequest['mediaKind'], origin: AssetSwitchOrigin): NonNullable<AssetRequest['presentation']> {
  switch (origin) {
    case 'row':
      return 'panel';
    case 'menu':
      return mediaKind === 'image' ? 'panel' : 'overlay';
    default: {
      const exhaustive: never = origin;
      return exhaustive;
    }
  }
}

export function assetSwitchRequest(what: {
  readonly mediaKind: AssetRequest['mediaKind'];
  readonly current: string;
  readonly origin: AssetSwitchOrigin;
  readonly replacing: string;
  readonly onPick: (picked: string) => void;
}): AssetRequest {
  assert(what.current.length > 0, 'A switched asset names its file');
  const presentation = assetSwitchPresentation(what.mediaKind, what.origin);
  assert(presentation === 'panel' || what.origin === 'menu', 'A row click always opens the Assets panel');
  return { mediaKind: what.mediaKind, current: what.current, presentation, replacing: what.replacing, onPick: (picked) => what.onPick(picked) };
}
