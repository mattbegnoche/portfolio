import { toArray, toRecord } from '../../../../../shared/core/record';
import type { WireAssetEntry } from '../../../../../shared/ipc/ipcResults';
import AssetThumb from '../../../../ui/AssetThumb';
import { assetRelCandidates } from '../../../../ui/assetPath';
import { CodeInline } from '../../../../ui/CodeBlock';
import { ManagedValue, useCodeAccess } from '../../../../ui/CodeAccess';
import { ElementImageIcon } from '../../../../ui/ElementIcons';
import { useFormat, useTranslate } from '../../../../lib/i18n/useTranslate';
import { EXPR_KEY, isExpr, type FieldType } from '../../cmsSchema';
import { cellText } from '../../remoteColumns';
import { Chips, ColorCell, CountCell, EmptyCell, plainText, PreviewText, SwitchCell } from '../CellParts';
import { RichCellText } from '../RichCell';

type AssetFile = Extract<WireAssetEntry, { readonly isDir: false }>;

export interface LocalPreviewContext {
  readonly files: ReadonlyMap<string, AssetFile>;
  readonly folder: string;
}

export function LocalPreview(props: { readonly type: FieldType; readonly value: unknown; readonly context: LocalPreviewContext }) {
  const { type, value } = props;
  const translate = useTranslate();
  const format = useFormat();
  switch (type) {
    case 'text':
    case 'empty':
    case 'longtext':
      return <RichCellText source={String(value ?? '')} />;
    case 'email':
    case 'link':
    case 'phone':
      return <PreviewText text={plainText(String(value ?? ''))} />;
    case 'number':
      return <PreviewText text={String(value ?? '')} />;
    case 'boolean':
      return <SwitchCell on={value === true} />;
    case 'date':
      return <PreviewText text={value === undefined || value === '' ? '' : cellText(String(value), { translate, format })} />;
    case 'color':
      return <ColorCell color={String(value ?? '')} />;
    case 'image':
      return <ImagePreview value={value} context={props.context} />;
    case 'list': {
      const list = toArray(value) ?? [];
      return <Chips labels={list.slice(0, 3).map((entry) => plainText(String(entry ?? '')))} count={list.length} />;
    }
    case 'objects': {
      const list = toArray(value) ?? [];
      return <CountCell count={list.length} />;
    }
    case 'object':
      return <PreviewText text={groupLine(value)} dim={true} />;
    case 'code':
      return <CodePreview value={value} />;
    default: {
      const exhaustive: never = type;
      return exhaustive;
    }
  }
}

function CodePreview(props: { readonly value: unknown }) {
  const access = useCodeAccess();
  if (!access) {
    return <ManagedValue />;
  }
  const text = isExpr(props.value) ? props.value[EXPR_KEY] : String(props.value ?? '');
  return <CodeInline text={text.slice(0, 200)} language="javascript" className="cms-table-code" />;
}

function ImagePreview(props: { readonly value: unknown; readonly context: LocalPreviewContext }) {
  const { value, context } = props;
  const asset = isExpr(value) ? value['__asset'] : undefined;
  const path = typeof asset === 'string' ? asset : typeof value === 'string' ? value : '';
  if (path === '') {
    return <EmptyCell />;
  }
  const candidates = typeof asset === 'string' ? [asset] : assetRelCandidates(path, context.folder);
  const file = candidates.map((candidate) => context.files.get(candidate)).find((entry) => entry !== undefined);
  return (
    <span className="cms-table-image">
      {file === undefined ? (
        <span className="cms-table-thumb is-placeholder">
          <ElementImageIcon size={12} />
        </span>
      ) : (
        <AssetThumb file={file} className="cms-table-thumb" downscale={{ key: `${file.abs}:${file.modifiedMs ?? file.size}` }} />
      )}
      <span className="cms-table-text is-dim">{path.split('/').at(-1)}</span>
    </span>
  );
}

function groupLine(value: unknown): string {
  const record = toRecord(value);
  if (record === undefined) {
    return '';
  }
  return Object.values(record)
    .filter((entry): entry is string | number => typeof entry === 'string' || typeof entry === 'number')
    .slice(0, 4)
    .map(String)
    .join(' · ');
}
