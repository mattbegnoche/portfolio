import { createContext } from 'react';
import type { ScanComponent } from '../../shared/properties/projectScan';
import { foldForSearch } from './dropdownSearch';

export const MdxComponentsContext = createContext<readonly ScanComponent[]>([]);

export function insertableComponents(components: readonly ScanComponent[]): readonly ScanComponent[] {
  return components
    .filter((component) => component.isLayout !== true)
    .filter((component) => component.file !== undefined)
    .filter((component) => /^[A-Z]\w*$/.test(component.name));
}

export interface ComponentPickerRow {
  readonly component: ScanComponent;
  readonly folder: string;
}

export function componentPickerRows(components: readonly ScanComponent[], query: string): readonly ComponentPickerRow[] {
  const rows = insertableComponents(components)
    .filter((component) => query === '' || foldForSearch(`${component.name} ${component.folder}`).includes(query))
    .map((component) => ({ component, folder: component.folder }));
  const starts = (row: ComponentPickerRow): number => (query !== '' && foldForSearch(row.component.name).startsWith(query) ? 0 : 1);
  return [...rows].sort(
    (first, second) => first.folder.localeCompare(second.folder) || starts(first) - starts(second) || first.component.name.localeCompare(second.component.name),
  );
}
