
import type { Attr } from '../../../shared/page/pageNode';
import { assert } from '../../../shared/core/assert';
import ListField from './ListField';
import { arrayItems, arrayText, type ItemField } from './arrayValue';
import { conformedItem, type ItemShapeField } from './listItemShape';
import { objectGroupFieldsOf, objectGroupText, requiredMembers } from './objectGroupValue';
import type { PropControlState } from './propFieldModel';
import './objectGroupField.css';

export interface ObjectGroupFieldProps {
  readonly state: PropControlState;
  readonly shape: readonly ItemShapeField[];
  readonly original: readonly ItemField[];
}

export default function ObjectGroupField({ state, shape, original }: ObjectGroupFieldProps) {
  assert(shape.length > 0, 'ObjectGroupField: the type names a field');
  const { field, onChange, label } = state;
  const quote = original.find((own) => own.quote !== undefined)?.quote ?? '"';
  const required = requiredMembers(field.shape);
  const fields = conformedItem({ fields: original }, shape, quote).fields ?? [];
  const literalOf = (text: string): string | undefined => {
    const item = arrayItems(text, 0, 'bindable')?.[0];
    return item?.fields === undefined ? undefined : objectGroupText(item.fields, original, shape, required, quote);
  };
  return (
    <div className="props-field">
      {label}
      <div className="object-group" role="group" aria-label={field.name}>
        <ListField
          layout="one-item"
          value={arrayText([{ fields }])}
          itemShape={shape}
          requiredFields={required}
          itemsMax={1}
          projectPath={state.assetContext?.projectPath}
          filePath={state.assetContext?.filePath}
          bindContext={state.bindContext}
          dataContext={state.dataContext}
          linkContext={state.linkContext}
          onChange={(text, immediate) => {
            const next = literalOf(text);
            if ((next ?? '').trim() !== state.valueText.trim()) {
              const value: Attr | undefined = next === undefined ? undefined : { type: 'expr', value: next };
              onChange(value, immediate);
            }
          }}
        />
      </div>
    </div>
  );
}

export function objectGroupOriginal(valueText: string | undefined, shape: readonly ItemShapeField[] | undefined): readonly ItemField[] | undefined {
  if (shape === undefined || shape.length === 0) {
    return undefined;
  }
  return objectGroupFieldsOf(valueText);
}
