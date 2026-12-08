import { useState, type ComponentType } from 'react';
import { assert } from '../../../../../shared/core/assert';
import type { WebSourceInfo } from '../../../../../shared/properties/cmsSources/collectionSource';
import type { GeneratedSourceKind } from '../../../../../shared/properties/cmsSources/sourceKinds';
import { canChangeSources } from '../../../../../shared/properties/cmsSources/sourcePermissions';
import type { MessageKey } from '../../../../../shared/properties/i18n/messageRef';
import { canFetchWebSources } from '../../../../ipc/editorEnvironment';
import { useTranslate } from '../../../../lib/i18n/useTranslate';
import { useCurrentRole } from '../../../../lib/useCurrentRole';
import { reportErrorToast } from '../../../../ui/errorNotices';
import { ExternalIcon, LinkIcon, MoreIcon, TrashIcon } from '../../../../ui/Icons';
import Menu, { useMenuTrigger, type MenuEntry } from '../../../../ui/Menu';

export type WebSourceKind = Extract<GeneratedSourceKind, 'sheet-link' | 'rest-api' | 'rss-feed'>;

export type WebSourceDialog = ComponentType<{ readonly projectPath: string; readonly collection: string; readonly url: string; readonly onClose: () => void }>;
export type WebSourceRemoveDialog = ComponentType<{ readonly projectPath: string; readonly collection: string; readonly onClose: () => void }>;

export interface WebSourceActions {
  readonly kind: WebSourceKind;
  readonly open: (url: string) => { readonly label: MessageKey; readonly url: string } | undefined;
  readonly openInBrowser: (url: string) => Promise<void>;
  readonly change: { readonly label: MessageKey; readonly Dialog: WebSourceDialog };
  readonly Remove: WebSourceRemoveDialog;
  readonly unavailable?: () => MessageKey | undefined;
}

export function webSourceUnavailable(actions: Pick<WebSourceActions, 'unavailable'>): MessageKey | undefined {
  if (!canFetchWebSources) {
    return 'cmsSources.web.desktopOnly';
  }
  return actions.unavailable?.();
}

type Open = 'none' | 'change' | 'remove';

export function WebSourceMenu(props: {
  readonly projectPath: string;
  readonly collection: string;
  readonly web: WebSourceInfo;
  readonly actions: WebSourceActions;
}) {
  const translate = useTranslate();
  const role = useCurrentRole();
  const menu = useMenuTrigger();
  const [open, setOpen] = useState<Open>('none');
  assert(props.web.url.startsWith('https://'), 'A web source reads an https address');
  const page = props.actions.open(props.web.url);
  const changes = canChangeSources(role) && webSourceUnavailable(props.actions) === undefined;
  const entries: MenuEntry[] = [
    {
      kind: 'item',
      id: 'open',
      icon: <ExternalIcon size={14} />,
      label: translate(page?.label ?? 'cmsSources.web.openLink'),
      disabled: page === undefined,
      onSelect: () => {
        if (page !== undefined) {
          props.actions.openInBrowser(page.url).catch((error: unknown) => reportErrorToast(String(error)));
        }
      },
    },
  ];
  if (changes) {
    entries.push(
      { kind: 'item', id: 'change', icon: <LinkIcon size={14} />, label: translate(props.actions.change.label), onSelect: () => setOpen('change') },
      { kind: 'item', id: 'remove', icon: <TrashIcon size={14} />, label: translate('cmsSources.web.remove'), onSelect: () => setOpen('remove') },
    );
  }
  assert(entries.length <= 3, 'A web source menu has at most three rows');
  const close = () => setOpen('none');
  const { Dialog } = props.actions.change;
  const { Remove } = props.actions;
  return (
    <>
      <button
        ref={menu.ref}
        type="button"
        className="ghost cms-source-refresh"
        data-tooltip={translate('cmsSources.web.menu')}
        aria-label={translate('cmsSources.web.menu')}
        aria-haspopup="menu"
        aria-expanded={menu.open}
        onClick={menu.toggle}
      >
        <MoreIcon size={12} />
      </button>
      <Menu
        open={menu.open}
        anchor={menu.anchor}
        entries={entries}
        label={translate('cmsSources.web.menu')}
        placement="below-end"
        widthPxMin={200}
        onClose={menu.close}
      />
      {open === 'change' && <Dialog projectPath={props.projectPath} collection={props.collection} url={props.web.url} onClose={close} />}
      {open === 'remove' && <Remove projectPath={props.projectPath} collection={props.collection} onClose={close} />}
    </>
  );
}
