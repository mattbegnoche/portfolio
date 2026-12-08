
import type { DataHome, LoopScope } from '../../../editor/dataHome/dataHomeTypes';

export interface DataHomeRequest {
  readonly name: string;
  readonly frontmatter: string;
  readonly loops: readonly LoopScope[];
}

export type OpenableDataHome = Exclude<DataHome, { readonly kind: 'code-only' }>;

export interface DataHomeHost {
  readonly file: string;
  readonly resolve: (request: DataHomeRequest) => Promise<DataHome>;
  readonly open: (home: OpenableDataHome, name: string) => void;
}

export function isOpenable(home: DataHome): home is OpenableDataHome {
  return home.kind !== 'code-only';
}
