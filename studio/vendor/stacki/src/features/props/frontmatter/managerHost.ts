import type { FileCode } from '../../../../shared/engine/variableRename';
import type { ManagerOperation } from '../../../../shared/engine/frontmatterManager/managerEdit';
import type { ManagerProblem } from '../../../../shared/engine/frontmatterManager/managerTypes';
import type { CodeReveal } from '../../../lib/codeReveal';
import type { ScanComponent } from '../../../../shared/properties/projectScan';

export interface FrontmatterManagerHost {
  readonly file: FileCode | undefined;
  readonly pagePath: string | undefined;
  readonly components: readonly ScanComponent[];
  readonly apply: ((operation: ManagerOperation) => ManagerProblem | undefined) | undefined;
  readonly resolve: ((spec: string) => Promise<string | undefined>) | undefined;
  readonly readText: ((path: string) => Promise<string | undefined>) | undefined;
  readonly findFiles: ((query: string) => Promise<readonly string[]>) | undefined;
  readonly thumbnailPath: ((path: string) => string | undefined) | undefined;
  readonly openFile: ((path: string, at?: CodeReveal) => void) | undefined;
  readonly openPackages: ((name: string) => void) | undefined;
  readonly selectNode: ((nodeId: string) => void) | undefined;
  readonly openCode: ((at?: CodeReveal) => void) | undefined;
  readonly openCollection?: ((collection: string, entry: string | undefined) => void) | undefined;
}
