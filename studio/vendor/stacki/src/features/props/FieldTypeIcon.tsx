
import type { PropField } from '../../../shared/properties/propSchema';
import { ComponentPropertiesIcon, ElementSlotIcon, FieldListIcon } from '../../ui/Icons';
import { CHIP_KIND_ICONS } from '../../ui/chipKind/chipIcons';
import { IMAGE_LIMITS, isImageType } from '../../editor/imagePropDefault';

export function fieldIconType(field: Pick<PropField, 'type' | 'codeKind'> & { readonly typeText?: string | undefined }): string {
  if (field.type === 'code' && field.codeKind === undefined) {
    return 'list';
  }
  const typeText = field.typeText ?? '';
  if (typeText.length <= IMAGE_LIMITS.sourceCharsMax) {
    if (isImageType(typeText)) {
      return 'image';
    }
  }
  return field.type;
}

export function FieldTypeIcon({ type, name, size = 12 }: { readonly type: string; readonly name: string; readonly size?: number }) {
  const className = `prop-label-icon is-${type}`;
  if (type === 'slot' || name === 'slot') {
    return <ElementSlotIcon size={size} className={className} />;
  }
  switch (type) {
    case 'list':
      return <FieldListIcon size={size} className={className} />;
    case 'image': {
      const Icon = CHIP_KIND_ICONS.image;
      return <Icon size={size} className={className} />;
    }
    case 'number': {
      const Icon = CHIP_KIND_ICONS.number;
      return <Icon size={size} className={className} />;
    }
    case 'boolean': {
      const Icon = CHIP_KIND_ICONS.boolean;
      return <Icon size={size} className={className} />;
    }
    case 'enum':
      return <ComponentPropertiesIcon size={size} className={className} />;
    case 'attrs': {
      const Icon = CHIP_KIND_ICONS.object;
      return <Icon size={size} className={className} />;
    }
    case 'code':
    case 'style': {
      const Icon = CHIP_KIND_ICONS.expression;
      return <Icon size={size} className={className} />;
    }
    case 'string':
    case 'other': {
      const Icon = CHIP_KIND_ICONS.text;
      return <Icon size={size} className={className} />;
    }
    default:
      return undefined;
  }
}
