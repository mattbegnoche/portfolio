import { useState, type ReactNode } from 'react';
import { assert } from '../../../shared/core/assert';
import type { ScanPage } from '../../../shared/properties/projectScan';
import { useTranslate } from '../../lib/i18n/useTranslate';
import { pageFolderDisplayName } from '../../lib/pageName';
import { copyText } from '../../ui/copyText';
import { reportErrorToast } from '../../ui/errorNotices';
import {
  ArrowRightIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CloseIcon,
  CmsIcon,
  CodeIcon,
  CopyIcon,
  FileIcon,
  FolderIcon,
  FolderOpenIcon,
  HideIcon,
  HomeIcon,
  LinkIcon,
  MoreIcon,
  PencilIcon,
  PreviewIcon,
  WarningTriangleIcon,
} from '../../ui/Icons';
import Menu, { useMenuTrigger, type MenuEntry } from '../../ui/Menu';
import { renderingModeIcon } from '../../ui/renderingModeIcon';
import TipAnchor from '../../ui/TipAnchor';
import { factOf, rowIcon, rowTitle, type PageFacts, type RowIcon } from './sitemapFacts';
import { pageTotal, writtenPath } from './sitemapRows';
import { markedParts, splitPath } from './sitemapSearch';
import { folderState, pageMatches, type FolderRow, type PageItem, type PageRow } from './sitemapTree';
import type { HideTool, RowHideAction } from './useSitemapHiding';

const INDENT_PX = 14;
export const ROUTE_PAGES_STEP = 100;
const ROW_ENTRIES_MAX = 8;

export type RowNames = 'titles' | 'paths';

export interface RowTools {
  readonly choose:
    | {
        readonly page: (page: PageItem, list: boolean) => void;
        readonly folder: (row: FolderRow, list: boolean) => void;
        readonly lockedBy: (page: PageItem) => string | undefined;
      }
    | undefined;
  readonly hide: HideTool | undefined;
  readonly remove: ((url: string) => void) | undefined;
  readonly edit: ((url: string, typed: string) => void) | undefined;
  readonly details: ((page: PageItem) => void) | undefined;
  readonly openPage: ((page: ScanPage) => void) | undefined;
  readonly facts: PageFacts;
  readonly names: RowNames;
  readonly query: string;
}

function indent(depth: number): { readonly paddingInlineStart: string } {
  assert(depth >= 0, 'A depth is never negative');
  assert(Number.isSafeInteger(depth), 'A depth is a whole number');
  return { paddingInlineStart: `${depth * INDENT_PX + 4}px` };
}

const ICONS: Readonly<Record<RowIcon, ReactNode>> = {
  home: <HomeIcon size={14} />,
  page: <FileIcon size={14} />,
  content: <CmsIcon size={14} />,
  link: <LinkIcon size={14} />,
};

function LeadIcon({ icon }: { readonly icon: RowIcon }) {
  return (
    <span className="sitemap-icon" aria-hidden="true" data-sitemap-icon={icon}>
      {ICONS[icon]}
    </span>
  );
}

function Marked({ text, query }: { readonly text: string; readonly query: string }) {
  return (
    <>
      {markedParts(text, query).map((part, index) =>
        part.match ? (
          <mark key={index} className="sitemap-match">
            {part.text}
          </mark>
        ) : (
          part.text
        ),
      )}
    </>
  );
}

export function PathName({ path, query }: { readonly path: string; readonly query: string }) {
  const { parent, last } = splitPath(path);
  return (
    <span className="sitemap-name" dir="ltr" data-sitemap-name>
      {parent !== '' && (
        <span className="sitemap-parent">
          <Marked text={parent} query={query} />
        </span>
      )}
      <span className="sitemap-last">
        <Marked text={last} query={query} />
      </span>
    </span>
  );
}

function TitledName({ title, path, query }: { readonly title: string; readonly path: string; readonly query: string }) {
  return (
    <span className="sitemap-name" data-sitemap-name data-sitemap-title={title}>
      <span className="sitemap-last">
        <Marked text={title} query={query} />
      </span>
      <span className="sitemap-address" dir="ltr">
        <Marked text={path} query={query} />
      </span>
    </span>
  );
}

function RowName({ title, path, tools }: { readonly title: string | undefined; readonly path: string; readonly tools: RowTools }) {
  if (title === undefined || tools.names === 'paths') {
    return <PathName path={path} query={tools.query} />;
  }
  return <TitledName title={title} path={path} query={tools.query} />;
}

function MarkIcon({ label, tip, mark, icon }: { readonly label: string; readonly tip: string; readonly mark: string; readonly icon: ReactNode }) {
  return (
    <TipAnchor text={tip} className="sitemap-mark-anchor">
      <span className="sitemap-mark-icon" role="img" aria-label={label} tabIndex={-1} data-sitemap-mark={mark}>
        {icon}
      </span>
    </TipAnchor>
  );
}

function RowMarks({ page }: { readonly page: PageItem }) {
  const translate = useTranslate();
  const hidden = page.listed === 'out' || page.compared === 'pages-only';
  return (
    <>
      {page.server === true && (
        <MarkIcon
          label={translate('pages.rendering.serverRow')}
          tip={translate('sitemapPanel.help.server')}
          mark="server"
          icon={renderingModeIcon('server', 12)}
        />
      )}
      {hidden && (
        <MarkIcon
          label={translate('seo.sitemap.notInSitemap')}
          tip={`${translate('seo.sitemap.notInSitemap')}. ${page.why ?? ''}`.trim()}
          mark="hidden"
          icon={<HideIcon size={12} />}
        />
      )}
      {!hidden && page.noindex === true && (
        <MarkIcon
          label={translate('seo.sitemap.mark.noindex')}
          tip={page.why ?? translate('seo.sitemap.why.noindex')}
          mark="noindex"
          icon={<HideIcon size={12} />}
        />
      )}
      {page.compared === 'result-only' && (
        <MarkIcon
          label={translate('seo.sitemap.mark.resultOnly')}
          tip={page.why ?? translate('seo.sitemap.why.resultOnly')}
          mark="result-only"
          icon={<WarningTriangleIcon size={12} />}
        />
      )}
      {page.listed === 'unknown' && (
        <MarkIcon label={translate('seo.sitemap.state.code')} tip={page.why ?? translate('seo.sitemap.why.code')} mark="code" icon={<CodeIcon size={12} />} />
      )}
    </>
  );
}

function RowMenu({ entries, name }: { readonly entries: readonly MenuEntry[]; readonly name: string }) {
  const translate = useTranslate();
  const menu = useMenuTrigger();
  assert(entries.length <= ROW_ENTRIES_MAX, 'A row menu holds a handful of actions');
  if (entries.length === 0) {
    return <span className="sitemap-row-menu-slot" aria-hidden="true" />;
  }
  const label = translate('sitemapPanel.row.actions', { name });
  return (
    <>
      <button
        ref={menu.ref}
        type="button"
        className="sitemap-row-menu"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={menu.open}
        tabIndex={-1}
        data-sitemap-row-menu
        onClick={(event) => {
          event.stopPropagation();
          menu.toggle();
        }}
      >
        <MoreIcon size={13} />
      </button>
      <Menu open={menu.open} anchor={menu.anchor} entries={entries} label={label} placement="below-end" widthPxMin={200} onClose={menu.close} />
    </>
  );
}

function copyEntry(translate: ReturnType<typeof useTranslate>, url: string): MenuEntry {
  return {
    kind: 'item',
    id: 'copy',
    icon: <CopyIcon size={14} />,
    label: translate('seo.sitemap.copyAddress'),
    tooltip: url,
    onSelect: () => {
      void copyText(url).then((answer) => {
        if (answer === 'failed') {
          reportErrorToast(translate('seo.sitemap.copyFailed'));
        }
      });
    },
  };
}

function openEntry(translate: ReturnType<typeof useTranslate>, tools: RowTools, item: PageItem): MenuEntry | undefined {
  const fact = item.fromRoute === true || item.origin === 'extra' ? undefined : factOf(tools.facts, item);
  const openPage = tools.openPage;
  if (fact === undefined || openPage === undefined) {
    return undefined;
  }
  return {
    kind: 'item',
    id: 'open',
    icon: <ArrowRightIcon size={14} />,
    label: translate('sitemapPanel.row.open'),
    tooltip: translate('sitemapPanel.row.openHelp', { name: fact.title }),
    onSelect: () => openPage(fact.page),
  };
}

function hideEntry(id: string, action: RowHideAction, label: string): MenuEntry {
  return {
    kind: 'item',
    id,
    icon: action.mode === 'hide' ? <HideIcon size={14} /> : <PreviewIcon size={14} />,
    label,
    tooltip: action.tip,
    disabled: !action.enabled,
    onSelect: action.run,
  };
}

function chooseEntries(translate: ReturnType<typeof useTranslate>, page: PageItem, tools: RowTools): readonly MenuEntry[] {
  const { choose, remove, hide } = tools;
  if (page.origin === 'extra') {
    return remove === undefined
      ? []
      : [
          {
            kind: 'item',
            id: 'remove',
            icon: <CloseIcon size={14} />,
            label: translate('sitemapPanel.row.remove'),
            danger: true,
            onSelect: () => remove(page.url),
          },
        ];
  }
  if (page.compared === 'result-only') {
    return [];
  }
  if (hide !== undefined) {
    const action = hide({ kind: 'page', page });
    return [hideEntry(action.mode === 'hide' ? 'leave-out' : 'list', action, translate(action.mode === 'hide' ? 'seo.sitemap.hide' : 'seo.sitemap.show'))];
  }
  if (choose === undefined || page.listed === 'unknown' || page.compared !== undefined) {
    return [];
  }
  const locked = choose.lockedBy(page);
  const list = page.listed !== 'in';
  return [
    {
      kind: 'item',
      id: list ? 'list' : 'leave-out',
      icon: list ? <PreviewIcon size={14} /> : <HideIcon size={14} />,
      label: translate(list ? 'seo.sitemap.show' : 'seo.sitemap.hide'),
      disabled: locked !== undefined,
      ...(locked === undefined ? {} : { tooltip: translate('seo.sitemap.why.folder') }),
      onSelect: () => choose.page(page, list),
    },
  ];
}

function pageEntries(translate: ReturnType<typeof useTranslate>, page: PageItem, tools: RowTools, onEdit: (() => void) | undefined): readonly MenuEntry[] {
  const entries: MenuEntry[] = [];
  const open = openEntry(translate, tools, page);
  if (open !== undefined) {
    entries.push(open);
  }
  entries.push(copyEntry(translate, page.url));
  if (onEdit !== undefined) {
    entries.push({ kind: 'item', id: 'edit', icon: <PencilIcon size={14} />, label: translate('sitemapPanel.row.edit'), onSelect: onEdit });
  }
  const details = tools.details;
  if (details !== undefined && page.listed === 'in') {
    entries.push({
      kind: 'item',
      id: 'details',
      icon: <PencilIcon size={14} />,
      label: translate('sitemapPanel.row.options'),
      tooltip: translate('sitemapPanel.row.optionsHelp'),
      onSelect: () => details(page),
    });
  }
  entries.push(...chooseEntries(translate, page, tools));
  return entries;
}

function folderEntries(translate: ReturnType<typeof useTranslate>, row: FolderRow, tools: RowTools): readonly MenuEntry[] {
  const entries: MenuEntry[] = [];
  const index = row.index;
  const path = `${row.path}/`;
  if (index !== undefined) {
    const open = openEntry(translate, tools, index);
    if (open !== undefined) {
      entries.push(open);
    }
    entries.push(copyEntry(translate, index.url));
  }
  const { hide, choose } = tools;
  if (hide !== undefined) {
    if (index !== undefined) {
      const page = hide({ kind: 'page', page: index });
      entries.push(hideEntry('page', page, translate(page.mode === 'hide' ? 'seo.sitemap.hidePage' : 'seo.sitemap.showPage')));
    }
    const folder = hide({ kind: 'folder', row });
    entries.push(hideEntry('folder', folder, translate(folder.mode === 'hide' ? 'seo.sitemap.folderOut' : 'seo.sitemap.folder', { name: path })));
    return entries;
  }
  const state = folderState(row.pages);
  if (choose !== undefined && state !== 'unknown') {
    const list = state === 'out';
    entries.push({
      kind: 'item',
      id: list ? 'list' : 'leave-out',
      icon: list ? <PreviewIcon size={14} /> : <HideIcon size={14} />,
      label: translate(list ? 'seo.sitemap.folder' : 'seo.sitemap.folderOut', { name: path }),
      onSelect: () => choose.folder(row, list),
    });
  }
  return entries;
}

function Twisty(props: { readonly open: boolean; readonly label: string; readonly onToggle: () => void } | { readonly open: undefined }) {
  if (props.open === undefined) {
    return <span className="sitemap-twisty" aria-hidden="true" />;
  }
  return (
    <button
      type="button"
      className="sitemap-twisty sitemap-twisty-button"
      aria-expanded={props.open}
      aria-label={props.label}
      tabIndex={-1}
      onClick={(event) => {
        event.stopPropagation();
        props.onToggle();
      }}
    >
      {props.open ? <ChevronDownIcon size={12} /> : <ChevronRightIcon size={12} />}
    </button>
  );
}

function PageCount({ count }: { readonly count: number | undefined }) {
  const translate = useTranslate();
  const words = count === undefined ? translate('seo.sitemap.routeUnknown') : translate('seo.sitemap.pageCount', { count });
  return (
    <span className="sitemap-count" aria-label={words} data-sitemap-count={words}>
      {count === undefined ? '–' : count}
    </span>
  );
}

function rowAttributes(depth: number, fold: { readonly expanded: boolean | undefined }) {
  return { role: 'treeitem', 'aria-level': depth + 1, 'aria-expanded': fold.expanded, tabIndex: -1, 'data-sitemap-row': '' } as const;
}

export function FolderLine(props: { readonly row: FolderRow; readonly open: boolean; readonly onToggle: () => void; readonly tools: RowTools }) {
  const translate = useTranslate();
  const { row, tools } = props;
  const state = folderState(row.pages);
  const path = `${row.path}/`;
  const index = row.index;
  const title = (index === undefined ? undefined : rowTitle(tools.facts, index)) ?? pageFolderDisplayName(splitPath(path).last.replace(/\/$/, ''));
  const out = state === 'out' || index?.listed === 'out';
  return (
    <div
      {...rowAttributes(row.depth, { expanded: props.open })}
      className={out ? 'sitemap-row sitemap-folder sitemap-out' : 'sitemap-row sitemap-folder'}
      style={indent(row.depth)}
      data-sitemap-folder={row.path}
      data-sitemap-index={index === undefined ? undefined : index.path}
      data-sitemap-state={index?.listed}
      onClick={props.onToggle}
    >
      <Twisty open={props.open} label={path} onToggle={props.onToggle} />
      <span className="sitemap-icon" aria-hidden="true" data-sitemap-icon={index === undefined ? 'folder' : 'folder-page'}>
        {props.open ? <FolderOpenIcon size={14} /> : <FolderIcon size={14} />}
      </span>
      <RowName title={title} path={index === undefined ? path : writtenPath(index.url)} tools={tools} />
      <span className="sitemap-end">
        {state === 'out' && (
          <MarkIcon
            label={translate('seo.sitemap.notInSitemap')}
            tip={`${translate('seo.sitemap.notInSitemap')}. ${translate('seo.sitemap.why.folder')}`}
            mark="hidden"
            icon={<HideIcon size={12} />}
          />
        )}
        {state !== 'out' && index !== undefined && <RowMarks page={index} />}
        <PageCount count={pageTotal(row.pages)} />
        <RowMenu entries={folderEntries(translate, row, tools)} name={title} />
      </span>
    </div>
  );
}

function AddressEdit({ url, onDone, onSave }: { readonly url: string; readonly onDone: () => void; readonly onSave: (typed: string) => void }) {
  const translate = useTranslate();
  const [text, setText] = useState(url);
  const finish = (): void => {
    onDone();
    if (text.trim() !== url) {
      onSave(text);
    }
  };
  return (
    <input
      type="text"
      className="sitemap-address-edit"
      value={text}
      aria-label={translate('seo.sitemap.editAddress', { name: url })}
      spellCheck={false}
      autoComplete="off"
      autoFocus
      data-sitemap-address-edit
      onChange={(event) => setText(event.target.value)}
      onBlur={finish}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === 'Enter') {
          event.preventDefault();
          finish();
        } else if (event.key === 'Escape') {
          onDone();
        }
      }}
    />
  );
}

function rowClass(page: PageItem, extra: string): string {
  const classes = ['sitemap-row', extra];
  if (page.listed === 'out' || page.compared === 'pages-only') {
    classes.push('sitemap-out');
  }
  return classes.join(' ');
}

export function PageLine(props: { readonly row: PageRow; readonly tools: RowTools }) {
  const translate = useTranslate();
  const [editing, setEditing] = useState(false);
  const { page, depth } = props.row;
  const { tools } = props;
  const edit = page.origin === 'extra' ? tools.edit : undefined;
  const title = rowTitle(tools.facts, page);
  return (
    <div
      {...rowAttributes(depth, { expanded: undefined })}
      className={rowClass(page, 'sitemap-page')}
      style={indent(depth)}
      data-sitemap-path={page.path}
      data-sitemap-state={page.listed}
    >
      <Twisty open={undefined} />
      <LeadIcon icon={rowIcon(page)} />
      {editing && edit !== undefined ? (
        <AddressEdit url={page.url} onDone={() => setEditing(false)} onSave={(typed) => edit(page.url, typed)} />
      ) : (
        <RowName title={title} path={writtenPath(page.url)} tools={tools} />
      )}
      <span className="sitemap-end">
        {page.hints !== undefined && <span className="sitemap-hints">{page.hints}</span>}
        <RowMarks page={page} />
        <RowMenu
          entries={pageEntries(translate, page, tools, edit === undefined || editing ? undefined : () => setEditing(true))}
          name={title ?? writtenPath(page.url)}
        />
      </span>
    </div>
  );
}

export function RouteLine(props: { readonly row: PageRow; readonly tools: RowTools; readonly open: boolean; readonly onToggle: () => void }) {
  const translate = useTranslate();
  const [shownMax, setShownMax] = useState(ROUTE_PAGES_STEP);
  const { page, depth } = props.row;
  const { tools } = props;
  const route = page.route;
  assert(route !== undefined, 'A file that makes many pages says what it makes');
  const wanted = tools.query.trim().toLowerCase();
  const searching = wanted !== '';
  const whole = searching && (route.label.toLowerCase().includes(wanted) || page.path.toLowerCase().includes(wanted));
  const pages = searching && !whole ? route.pages.filter((each) => pageMatches(each, wanted)) : route.pages;
  const open = searching ? pages.length > 0 : props.open;
  const hide = tools.hide;
  const entries: readonly MenuEntry[] =
    hide === undefined
      ? []
      : [
          hideEntry(
            'group',
            hide({ kind: 'group', item: page }),
            translate(page.listed === 'out' ? 'seo.sitemap.include' : 'seo.sitemap.exclude', { name: route.label }),
          ),
        ];
  return (
    <>
      <div
        {...rowAttributes(depth, { expanded: route.pages.length > 0 ? open : undefined })}
        className={page.listed === 'out' ? 'sitemap-row sitemap-route sitemap-out' : 'sitemap-row sitemap-route'}
        style={indent(depth)}
        data-sitemap-route={page.path}
        data-sitemap-state={page.listed}
        onClick={route.pages.length > 0 ? props.onToggle : undefined}
      >
        {route.pages.length > 0 ? (
          <Twisty open={open} label={translate('seo.sitemap.routeOpen', { name: route.label })} onToggle={props.onToggle} />
        ) : (
          <Twisty open={undefined} />
        )}
        <LeadIcon icon="content" />
        <TipAnchor text={translate('seo.sitemap.routeHelp', { path: page.path })} className="sitemap-route-anchor">
          <span className="sitemap-name">
            <span className="sitemap-last">
              <Marked text={route.label} query={tools.query} />
            </span>
          </span>
        </TipAnchor>
        <span className="sitemap-end">
          {page.server === true && <RowMarks page={{ ...page, listed: 'in', why: undefined }} />}
          {page.listed === 'out' && (
            <MarkIcon
              label={translate('seo.sitemap.notInSitemap')}
              tip={`${translate('seo.sitemap.notInSitemap')}. ${page.why ?? ''}`.trim()}
              mark="hidden"
              icon={<HideIcon size={12} />}
            />
          )}
          <PageCount count={route.total} />
          <RowMenu entries={entries} name={route.label} />
        </span>
      </div>
      {open &&
        pages.slice(0, shownMax).map((each) => (
          <div
            key={each.url}
            {...rowAttributes(depth + 1, { expanded: undefined })}
            className={rowClass(each, 'sitemap-route-page')}
            style={indent(depth + 1)}
            data-sitemap-path={each.path}
            data-sitemap-state={each.listed}
          >
            <Twisty open={undefined} />
            <LeadIcon icon={rowIcon(each)} />
            <PathName path={writtenPath(each.url)} query={tools.query} />
            <span className="sitemap-end">
              <RowMarks page={each} />
              <RowMenu entries={pageEntries(translate, each, tools, undefined)} name={writtenPath(each.url)} />
            </span>
          </div>
        ))}
      {open && pages.length > shownMax && (
        <ShowMore count={Math.min(ROUTE_PAGES_STEP, pages.length - shownMax)} onMore={() => setShownMax(shownMax + ROUTE_PAGES_STEP)} />
      )}
    </>
  );
}

export function ShowMore({ count, onMore }: { readonly count: number; readonly onMore: () => void }) {
  const translate = useTranslate();
  assert(count > 0, 'Show more shows something');
  return (
    <button type="button" className="sitemap-more" data-sitemap-more onClick={onMore}>
      {translate('seo.sitemap.showMore', { count })}
    </button>
  );
}
