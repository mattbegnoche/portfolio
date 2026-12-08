import { useState } from 'react';
import { useTranslate } from '../lib/i18n/useTranslate';
import { fitContain } from './fitContain';
import { CloseIcon } from './Icons';
import Popup from './Popup';
import { Skeleton } from './Skeleton';
import './imageViewer.css';

export interface ImageViewerProps {
  readonly name: string;
  readonly source: string | undefined;
  readonly note?: string | undefined;
  readonly onError?: (() => void) | undefined;
  readonly onClose: () => void;
}

interface Measured {
  readonly source: string;
  readonly width: number;
  readonly height: number;
}

export function ImageViewer({ name, source, note, onError, onClose }: ImageViewerProps) {
  const translate = useTranslate();
  const [measured, setMeasured] = useState<Measured | undefined>(undefined);
  const natural = measured !== undefined && measured.source === source ? measured : undefined;
  return (
    <Popup className="modal ai-lightbox" label={name} onClose={onClose}>
      {({ close }) => (
        <>
          {natural === undefined && (
            <span className="ai-lightbox-loading" role="status" aria-busy="true" aria-label={translate('ui.loading')}>
              <Skeleton width="100%" height="100%" radius="inherit" />
            </span>
          )}
          {source !== undefined && (
            <img
              key={source}
              className="ai-lightbox-image"
              src={source}
              alt={name}
              data-tooltip={note}
              style={natural === undefined ? { position: 'absolute', visibility: 'hidden', width: 1, height: 1 } : lightboxSize(natural)}
              onLoad={(event) => setMeasured({ source, width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })}
              onError={onError}
            />
          )}
          <button type="button" className="ghost ai-lightbox-close" aria-label={translate('ai.screenshot.close')} onClick={close}>
            <CloseIcon size={12} />
          </button>
        </>
      )}
    </Popup>
  );
}

const LIGHTBOX_WINDOW_SHARE = 0.92;
const LIGHTBOX_PADDING_PX = 16;

export function lightboxSize(
  natural: { readonly width: number; readonly height: number },
  view: { readonly width: number; readonly height: number } = { width: globalThis.innerWidth, height: globalThis.innerHeight },
): { readonly width: number; readonly height: number } {
  const box = {
    width: Math.min(natural.width, Math.floor(view.width * LIGHTBOX_WINDOW_SHARE) - LIGHTBOX_PADDING_PX),
    height: Math.min(natural.height, Math.floor(view.height * LIGHTBOX_WINDOW_SHARE) - LIGHTBOX_PADDING_PX),
  };
  return fitContain(
    { width: Math.max(1, natural.width), height: Math.max(1, natural.height) },
    { width: Math.max(1, box.width), height: Math.max(1, box.height) },
  );
}
