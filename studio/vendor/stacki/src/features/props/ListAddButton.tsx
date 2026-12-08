
import { useTranslate } from '../../lib/i18n/useTranslate';
import { itemFieldTitle } from '../../editor/itemFields';
import type { Translator } from '../../../shared/properties/i18n/messageRef';
import Menu, { useMenuTrigger, type MenuEntry } from '../../ui/Menu';
import { PlusIcon } from '../../ui/Icons';
import { VariantIcon } from './ListRowLook';
import type { ItemVariant } from './listItemVariants';

export interface ListAddButtonProps {
  readonly variants: readonly ItemVariant[];
  readonly disabled: boolean;
  readonly label: string;
  readonly onAdd: (trigger: HTMLElement, variant: ItemVariant | undefined) => void;
}

export default function ListAddButton({ variants, disabled, label, onAdd }: ListAddButtonProps) {
  const translate = useTranslate();
  const menu = useMenuTrigger();
  const entries: readonly MenuEntry[] = variants.map((variant) => ({
    kind: 'item',
    id: variant.id,
    label: variantName(variant, translate),
    icon: <VariantIcon variant={variant} />,
    onSelect: () => {
      if (menu.anchor !== undefined) {
        onAdd(menu.anchor, variant);
      }
    },
  }));
  const choosing = variants.length > 0;
  return (
    <>
      <button
        ref={menu.ref}
        type="button"
        className="list-field-add"
        disabled={disabled}
        aria-haspopup={choosing ? 'menu' : undefined}
        aria-expanded={choosing ? menu.open : undefined}
        onClick={(event) => (choosing ? menu.toggle() : onAdd(event.currentTarget, undefined))}
      >
        <PlusIcon size={12} />
        {label}
      </button>
      {choosing && (
        <Menu open={menu.open} anchor={menu.anchor} entries={entries} label={translate('props.list.addKind')} widthPxMin={160} onClose={menu.close} />
      )}
    </>
  );
}

export function variantName(variant: ItemVariant, translate: Translator): string {
  const look = variant.look;
  switch (look) {
    case 'text':
      return itemFieldTitle('text', translate);
    case 'image':
      return itemFieldTitle('image', translate);
    case 'link':
      return itemFieldTitle('link', translate);
    case 'object':
      return variant.kind === 'object' ? variant.name : itemFieldTitle('text', translate);
    default: {
      const exhaustive: never = look;
      return exhaustive;
    }
  }
}
