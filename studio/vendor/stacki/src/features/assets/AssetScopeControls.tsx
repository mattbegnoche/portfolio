import { useTranslate } from '../../lib/i18n/useTranslate';
import type { Translator } from '../../lib/i18n/localeContext';
import type { PanelExpansion } from '../../lib/panelExpansion';
import Menu, { useMenuTrigger, type MenuEntry } from '../../ui/Menu';
import SegmentedControl from '../../ui/SegmentedControl';
import { FilterIcon, FolderIcon, GridViewIcon, MaximizeIcon, MinimizeIcon } from '../../ui/Icons';
import { ASSET_KIND_FILTERS, type AssetKindFilter } from './assetKinds';
import type { AssetScope } from './assetScopePreferences';
import './assetScope.css';

export function AssetScopeToggle({ scope, onChange }: { readonly scope: AssetScope; readonly onChange: (scope: AssetScope) => void }) {
  const translate = useTranslate();
  const folders = translate('assets.scope.folders');
  const all = translate('assets.scope.all');
  return (
    <SegmentedControl<AssetScope>
      className="asset-scope"
      widthMode="hug"
      ariaLabel={translate('assets.scope.label')}
      value={scope}
      onChange={onChange}
      options={[
        { value: 'folders', label: <FolderIcon size={14} />, ariaLabel: folders, tooltip: folders },
        { value: 'all', label: <GridViewIcon size={14} />, ariaLabel: all, tooltip: all },
      ]}
    />
  );
}

export function AssetKindFilterButton({ kind, onChange }: { readonly kind: AssetKindFilter; readonly onChange: (kind: AssetKindFilter) => void }) {
  const translate = useTranslate();
  const menu = useMenuTrigger();
  const label = translate('assets.filter.label', { kind: kindText(kind, translate) });
  return (
    <>
      <button
        ref={menu.ref}
        type="button"
        className={`ghost asset-footer-filter ${kind === 'all' ? '' : 'is-active'}`}
        aria-label={label}
        data-tooltip={label}
        aria-haspopup="menu"
        aria-expanded={menu.open}
        onClick={menu.toggle}
      >
        <FilterIcon size={14} />
        {kind !== 'all' && <span className="asset-footer-filter-label">{kindText(kind, translate)}</span>}
      </button>
      <Menu
        open={menu.open}
        anchor={menu.anchor}
        label={translate('assets.filter.menu')}
        placement="above-end"
        entries={menu.open ? kindEntries(kind, translate, onChange) : []}
        onClose={menu.close}
      />
    </>
  );
}

export function kindEntries(kind: AssetKindFilter, translate: Translator, onChange: (kind: AssetKindFilter) => void): readonly MenuEntry[] {
  return ASSET_KIND_FILTERS.map((filter): MenuEntry => ({
    kind: 'item',
    id: `kind-${filter}`,
    label: kindText(filter, translate),
    checked: filter === kind,
    onSelect: () => onChange(filter),
  }));
}

export function AssetExpandButton({ expansion }: { readonly expansion: PanelExpansion | undefined }) {
  const translate = useTranslate();
  if (expansion === undefined) {
    return undefined;
  }
  const label = translate(expansion.expanded ? 'ui.panelExpansion.collapse' : 'ui.panelExpansion.expand');
  const tip = translate(expansion.expanded ? 'ui.panelExpansion.collapseTip' : 'ui.panelExpansion.expandTip');
  return (
    <button
      type="button"
      className="ghost asset-panel-expand"
      aria-label={label}
      data-tooltip={tip}
      aria-pressed={expansion.expanded}
      onClick={expansion.onToggle}
    >
      {expansion.expanded ? <MinimizeIcon size={14} /> : <MaximizeIcon size={14} />}
    </button>
  );
}

function kindText(kind: AssetKindFilter, translate: Translator): string {
  switch (kind) {
    case 'all':
      return translate('assets.filter.all');
    case 'image':
      return translate('assets.filter.image');
    case 'vector':
      return translate('assets.filter.vector');
    case 'video':
      return translate('assets.filter.video');
    case 'audio':
      return translate('assets.filter.audio');
    case 'font':
      return translate('assets.filter.font');
    case 'document':
      return translate('assets.filter.document');
    case 'other':
      return translate('assets.filter.other');
    default: {
      const exhaustive: never = kind;
      return exhaustive;
    }
  }
}
