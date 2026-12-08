
import type { Translator } from '../../../shared/properties/i18n/messageRef';
import { reportActionToast } from '../../ui/errorNotices';
import type { ToastBinding, ToastTicket } from '../../ui/toastRelevance';

export function reportCodeCleared(translate: Translator, ticket: ToastTicket, restore: () => void): void {
  reportActionToast(translate('props.codeCleared.notice'), 'info', [{ label: translate('props.codeCleared.restore'), run: restore }], {
    binding: fieldBinding(ticket),
  });
}

export function reportBindingRemoved(translate: Translator, ticket: ToastTicket, restore: () => void): void {
  reportActionToast(translate('props.bindingRemoved.notice'), 'info', [{ label: translate('props.bindingRemoved.undo'), run: restore }], {
    binding: fieldBinding(ticket),
  });
}

function fieldBinding(ticket: ToastTicket): ToastBinding {
  return { ticket, editsOwn: 1, selection: 'dismiss' };
}
