import type { RefObject } from 'react';
import { useEffect, useState } from 'react';
import { POPUP_STANDING_ATTRIBUTE } from '../../ui/popupDismiss';

export const POPUPS = `:is([role="menu"],[role="dialog"],[role="listbox"]):not([${POPUP_STANDING_ATTRIBUTE}])`;

export default function usePopupOpen(host: RefObject<HTMLElement> | undefined): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const look = () => setOpen(!!document.querySelector(POPUPS));
    look();
    const watch = new MutationObserver(look);
    watch.observe(document.body, { childList: true });
    if (host?.current) {
      watch.observe(host.current, { childList: true, subtree: true });
    }
    return () => watch.disconnect();
  }, [host]);
  return open;
}
