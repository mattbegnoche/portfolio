import { assert } from '../../../../shared/core/assert';
import RichPreview, { hasRichMarkup } from '../../../ui/richPreview/RichPreview';
import { PreviewText } from './CellParts';
import { TABLE_LIMITS } from './tableLimits';

export function RichCellText(props: { readonly source: string }) {
  const source = richCellSource(props.source);
  if (!hasRichMarkup(source)) {
    return <PreviewText text={source} />;
  }
  assert(source.length > 0, 'RichCellText: a value with markup has characters');
  return (
    <span className="cms-table-text cms-table-rich">
      <RichPreview source={source} tip="host" />
    </span>
  );
}

export function richCellSource(value: string): string {
  const source = value.length > TABLE_LIMITS.previewSourceCharsMax ? value.slice(0, TABLE_LIMITS.previewSourceCharsMax) : value;
  assert(source.length <= TABLE_LIMITS.previewSourceCharsMax, 'richCellSource: a cell reads a bounded start of its value');
  return source;
}
