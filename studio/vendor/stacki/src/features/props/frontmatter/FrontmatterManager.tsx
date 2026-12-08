import { useMemo } from 'react';
import { readInventory } from '../../../../shared/engine/frontmatterManager/readInventory';
import { sectionOf } from '../../../../shared/engine/frontmatterManager/importGroup';
import AssetsSection from './AssetsSection';
import ComponentsSection from './ComponentsSection';
import OtherFilesSection from './OtherFilesSection';
import VariablesSection from './VariablesSection';
import { foldedImports, isFolded } from './importFold';
import type { FrontmatterManagerHost } from './managerHost';
import './frontmatterManager.css';

export default function FrontmatterManager({ host, projectPath }: { readonly host: FrontmatterManagerHost; readonly projectPath: string | undefined }) {
  const file = host.file;
  const inventory = useMemo(() => (file === undefined ? undefined : readInventory(file)), [file]);
  if (inventory?.frontmatter === undefined) {
    return undefined;
  }
  const assets = inventory.imports.filter((entry) => sectionOf(entry.group) === 'assets');
  const components = inventory.imports.filter((entry) => sectionOf(entry.group) === 'components');
  const folded = foldedImports(inventory);
  const files = inventory.imports.filter((entry) => sectionOf(entry.group) === 'files' && !isFolded(folded, entry));
  return (
    <div className="fm-manager">
      <AssetsSection host={host} inventory={inventory} rows={assets} />
      <ComponentsSection host={host} inventory={inventory} rows={components} />
      <OtherFilesSection host={host} inventory={inventory} rows={files} />
      <VariablesSection host={host} inventory={inventory} folded={folded} projectPath={projectPath} filePath={host.pagePath} />
    </div>
  );
}
