
import { useMemo } from 'react';
import DataChip from '../../ui/DataChip';
import { pureBindingPath } from '../../editor/bindingPath';
import type { WireAssetEntry } from '../../../shared/ipc/ipcResults';
import { useTranslate } from '../../lib/i18n/useTranslate';
import AssetThumb from '../../ui/AssetThumb';
import { RemoteThumb } from '../../ui/AssetField';
import { assetRelCandidates, isExternalAsset } from '../../ui/assetPath';
import { BracesIcon, TextIcon } from '../../ui/Icons';
import { ElementImageIcon, ElementLinkIcon } from '../../ui/ElementIcons';
import { Skeleton } from '../../ui/Skeleton';
import { IMPORT_PENDING, useImportedRel } from '../../ui/importedImage';
import RichPreview, { hasRichMarkup, richPreviewOf } from '../../ui/richPreview/RichPreview';
import { itemLabel, type Item, type ItemField } from './arrayValue';
import { imageAltOf, imageSourceOf, type ItemVariant } from './listItemVariants';
import { assetImportOf } from './propFieldModel';
import './listRowLook.css';

export interface RowAssetContext {
  readonly projectPath: string | undefined;
  readonly filePath: string | undefined;
  readonly imports: unknown;
  readonly entries: readonly WireAssetEntry[] | undefined;
}

export function VariantIcon({ variant, size = 12 }: { readonly variant: ItemVariant; readonly size?: number }) {
  const look = variant.look;
  switch (look) {
    case 'text':
      return <TextIcon size={size} />;
    case 'image':
      return <ElementImageIcon size={size} />;
    case 'link':
      return <ElementLinkIcon size={size} />;
    case 'object':
      return <BracesIcon size={size} />;
    default: {
      const exhaustive: never = look;
      return exhaustive;
    }
  }
}

export function RowLeading({ item, variant, assets }: { readonly item: Item; readonly variant: ItemVariant | undefined; readonly assets: RowAssetContext }) {
  if (variant === undefined) {
    return undefined;
  }
  if (variant.look === 'image') {
    return <RowThumb source={imageSourceOf(item, variant)} assets={assets} />;
  }
  return <VariantIcon variant={variant} />;
}

export function RowWords({ item, variant }: { readonly item: Item; readonly variant: ItemVariant | undefined }) {
  const translate = useTranslate();
  if (variant?.look === 'image') {
    const alt = imageAltOf(item);
    if (alt !== undefined) {
      return <>{alt}</>;
    }
    return (
      <span className="list-field-blank" data-tooltip={translate('props.list.noAltTip')}>
        {translate('props.list.noAlt')}
      </span>
    );
  }
  return <RowLabel item={item} />;
}

export function RowLabel({ item }: { readonly item: Item }) {
  const translate = useTranslate();
  const label = itemLabel(item);
  if (label === '') {
    return <span className="list-field-blank">{translate('props.conditional.empty')}</span>;
  }
  if (labelIsWords(item, label)) {
    return hasRichMarkup(label) ? <RichPreview source={label} /> : <>{label}</>;
  }
  const path = pureBindingPath(`{${label}}`);
  return path === undefined ? <>{label}</> : <DataChip path={path} />;
}

export function rowLabelPlain(item: Item): string {
  const label = itemLabel(item);
  return labelIsWords(item, label) && hasRichMarkup(label) ? richPreviewOf(label).plain : label;
}

function labelIsWords(item: Item, label: string): boolean {
  if (item.fields === undefined) {
    return item.quote !== undefined;
  }
  return item.fields.some((field) => field.quote !== undefined && String(field.text) === label);
}

function RowThumb({ source, assets }: { readonly source: ItemField | undefined; readonly assets: RowAssetContext }) {
  const text = source?.text.trim() ?? '';
  const imported = source !== undefined && source.quote === undefined ? assetImportOf(text, assets.imports) : undefined;
  const importedRel = useImportedRel(imported?.spec, assets);
  const words = source?.quote !== undefined ? text : '';
  const candidates = useMemo(() => (importedRel === undefined ? assetRelCandidates(words) : [importedRel]), [importedRel, words]);
  const entry = useMemo(() => {
    for (const candidate of candidates) {
      const found = assets.entries?.find((own) => !own.isDir && own.rel === candidate);
      if (found !== undefined && !found.isDir) {
        return found;
      }
    }
    return undefined;
  }, [candidates, assets.entries]);
  if (words !== '' && isExternalAsset(words)) {
    return (
      <span className="list-field-thumb">
        <RemoteThumb url={words} hint="image" />
      </span>
    );
  }
  if (entry !== undefined) {
    return <AssetThumb file={entry} className="list-field-thumb" />;
  }
  const waiting = candidates.length > 0 && (assets.entries === undefined || importedRel === IMPORT_PENDING);
  if (waiting) {
    return (
      <span className="list-field-thumb">
        <Skeleton width="100%" height="100%" radius="0" />
      </span>
    );
  }
  return <ElementImageIcon size={12} />;
}
