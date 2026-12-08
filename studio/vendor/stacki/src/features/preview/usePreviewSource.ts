import { useEffect, useRef, useState } from 'react';
import { defaultsPreviewTransition } from '../../../shared/properties/previewRoute';

export function usePreviewSource(
  url: string | undefined,
  send: (message: unknown) => void,
  morphs: (before: string, after: string) => boolean = defaultsPreviewTransition,
) {
  const previous = useRef(url);
  const [source, setSource] = useState({ requested: url, frameURL: url, morph: false });
  if (source.requested !== url) {
    const morph = source.requested !== undefined && url !== undefined && morphs(source.requested, url);
    setSource({ requested: url, frameURL: morph ? source.frameURL : url, morph });
  }
  useEffect(() => {
    const before = previous.current;
    previous.current = url;
    if (before === url) {
      return;
    }
    if (before && url && source.requested === url && source.morph) {
      send({ type: 'avb:preview-route', url });
    }
  }, [url, send, source]);
  return {
    url: source.frameURL,
    loaded: () => {
      if (url) {
        send({ type: 'avb:preview-route', url });
      }
    },
  };
}
