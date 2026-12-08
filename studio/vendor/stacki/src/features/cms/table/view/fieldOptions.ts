import type { DropdownOption } from '../../../../ui/Dropdown';
import type { TableColumn } from '../tableTypes';

export function fieldOptions(columns: readonly TableColumn[]): readonly DropdownOption<string>[] {
  return columns.map((column) => ({ value: column.key, label: column.label, icon: column.icon }));
}
