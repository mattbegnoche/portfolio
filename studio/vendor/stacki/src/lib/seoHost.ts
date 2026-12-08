import type {
  SeoChanged,
  SeoChangeRequest,
  SeoReadRequest,
  SeoResult,
  SeoRevertRequest,
  SeoSaveRequest,
  SeoSetupRequest,
  SeoSourceText,
  SeoState,
  SeoTarget,
} from '../../shared/properties/seo/seoContract';
import type { GeneratedReply, GeneratedRequest } from '../../shared/properties/seo/seoGenerated';

export class SeoRefusal extends Error {
  override readonly name = 'SeoRefusal';
}

export interface SeoUndo {
  readonly label: string;
  readonly undo: () => Promise<void>;
  readonly redo: () => Promise<void>;
}

export interface SeoHost {
  readonly project: string;
  readonly write: boolean;
  readonly code: boolean;
  readonly read: (request: SeoReadRequest) => Promise<SeoState>;
  readonly change: (request: SeoChangeRequest) => Promise<SeoResult<SeoChanged>>;
  readonly setUp: (request: SeoSetupRequest) => Promise<SeoResult<SeoChanged>>;
  readonly revert: (request: SeoRevertRequest) => Promise<SeoResult<SeoChanged>>;
  readonly readSource: (request: { readonly target: SeoTarget; readonly file: string }) => Promise<SeoResult<SeoSourceText>>;
  readonly saveSource: (request: SeoSaveRequest) => Promise<SeoResult<SeoChanged>>;
  readonly generated: (request: GeneratedRequest) => Promise<GeneratedReply>;
  readonly build: ((request: GeneratedRequest) => Promise<GeneratedReply>) | undefined;
  readonly cancelBuild: (() => Promise<void>) | undefined;
  readonly preview: { readonly key: string; readonly start: (() => void) | undefined } | undefined;
  readonly openFile: ((file: string) => void) | undefined;
  readonly openCode: ((file: string, line: number | undefined) => void) | undefined;
  readonly openSitemapSettings: (() => void) | undefined;
  readonly openWebAddress: (() => void) | undefined;
  readonly openRobotsSettings: (() => void) | undefined;
  readonly record: (step: SeoUndo) => void;
  readonly watch: (changed: () => void) => () => void;
}
