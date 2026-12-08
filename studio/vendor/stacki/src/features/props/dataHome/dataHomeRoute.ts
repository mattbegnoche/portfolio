
import { assert } from '../../../../shared/core/assert';
import type { OpenableDataHome } from './dataHomeHost';

export type DataHomeRoute =
  | { readonly kind: 'content-collection'; readonly collection: string }
  | { readonly kind: 'connected-cms'; readonly connectionId: string; readonly collection: string }
  | { readonly kind: 'cms-data-file'; readonly rel: string }
  | { readonly kind: 'cms-file-fields'; readonly fileRel: string; readonly label: string }
  | { readonly kind: 'project-file'; readonly file: string }
  | { readonly kind: 'frontmatter'; readonly name: string };

export interface DataFileCatalog {
  readonly rels: ReadonlySet<string>;
}

const SOURCE_PREFIX = 'src/';
const GENERAL = '*general';

export function dataHomeRoute(home: OpenableDataHome, catalog: DataFileCatalog | undefined): DataHomeRoute {
  switch (home.kind) {
    case 'frontmatter-variable':
      return { kind: 'frontmatter', name: home.name };
    case 'content-collection':
    case 'remote-source':
      return { kind: 'content-collection', collection: home.collection };
    case 'cms':
      return { kind: 'connected-cms', connectionId: home.connectionId, collection: home.collection };
    case 'data-file':
      return dataFileRoute(home.file, home.exportName, catalog);
    default: {
      const exhaustive: never = home;
      return exhaustive;
    }
  }
}

function dataFileRoute(file: string, exportName: string | undefined, catalog: DataFileCatalog | undefined): DataHomeRoute {
  assert(file.length > 0, 'dataFileRoute: a file');
  if (!file.startsWith(SOURCE_PREFIX) || catalog === undefined) {
    return { kind: 'project-file', file };
  }
  const rel = file.slice(SOURCE_PREFIX.length);
  assert(!rel.startsWith('/'), 'dataFileRoute: a catalog address is relative to src/');
  if (exportName === undefined) {
    return catalog.rels.has(rel) ? { kind: 'cms-data-file', rel } : { kind: 'project-file', file };
  }
  const address = `${rel}#${exportName}`;
  if (catalog.rels.has(address)) {
    return { kind: 'cms-data-file', rel: address };
  }
  if (catalog.rels.has(`${rel}#${GENERAL}`)) {
    return { kind: 'cms-file-fields', fileRel: rel, label: rel };
  }
  return { kind: 'project-file', file };
}
