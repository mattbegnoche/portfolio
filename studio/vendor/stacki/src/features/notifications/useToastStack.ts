import { useCallback, useEffect, useState } from 'react';
import { placeToast, toastsAfterSignal, type ToastNotice } from '../../ui/toastNotice';
import { subscribeToastSignals, toastTicket } from '../../ui/toastRelevance';
export { TOAST_LIMIT, type ToastNotice, type ToastKind } from '../../ui/toastNotice';

export function useToastStack<Notice extends ToastNotice>() {
  const [notices, setNotices] = useState<readonly Notice[]>([]);
  const push = useCallback((notice: Notice) => {
    setNotices((current) => placeToast(current, notice, { now: toastTicket() }));
  }, []);
  const dismiss = useCallback((id: string) => {
    setNotices((current) => current.filter((notice) => notice.id !== id));
  }, []);
  useEffect(() => subscribeToastSignals((signal) => setNotices((current) => toastsAfterSignal(current, signal, { now: toastTicket() }))), []);
  return { notices, push, dismiss };
}
