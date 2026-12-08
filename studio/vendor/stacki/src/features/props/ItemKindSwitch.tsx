
import { useTranslate } from '../../lib/i18n/useTranslate';
import SegmentedControl from '../../ui/SegmentedControl';
import { variantName } from './ListAddButton';
import { VariantIcon } from './ListRowLook';
import type { ItemVariant } from './listItemVariants';
import './listRowLook.css';

export interface ItemKindSwitchProps {
  readonly variants: readonly ItemVariant[];
  readonly current: ItemVariant | undefined;
  readonly onSwitch: (variant: ItemVariant) => void;
}

export default function ItemKindSwitch({ variants, current, onSwitch }: ItemKindSwitchProps) {
  const translate = useTranslate();
  if (current === undefined) {
    return undefined;
  }
  const options = variants.map((variant) => ({
    value: variant.id,
    label: (
      <span className="list-item-kind-option">
        <VariantIcon variant={variant} />
        {variantName(variant, translate)}
      </span>
    ),
    ariaLabel: variantName(variant, translate),
  }));
  return (
    <SegmentedControl
      className="list-item-kind"
      ariaLabel={translate('props.list.kindSwitch')}
      options={options}
      value={current.id}
      onChange={(id) => {
        const next = variants.find((variant) => variant.id === id);
        if (next !== undefined && next.id !== current.id) {
          onSwitch(next);
        }
      }}
    />
  );
}
