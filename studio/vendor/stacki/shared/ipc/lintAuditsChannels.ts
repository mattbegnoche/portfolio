import { object, pathText } from '../core/boundary';
import {
  parseLintApplyRequest,
  parseLintCancelRequest,
  parseLintPlanRequest,
  parseLintRevertRequest,
  parseLintRunRequest,
} from '../properties/lintAudits/lintAuditsRequests';
import type { LintApplied, LintAuditsStatus, LintPlan, LintResult, LintRun } from '../properties/lintAudits/lintAuditsTypes';

const project = { projectPath: pathText };

export const LINT_AUDITS_PAYLOADS = {
  'lintAudits:status': object({ ...project }),
  'lintAudits:run': object({ ...project, request: parseLintRunRequest }),
  'lintAudits:cancel': object({ ...project, request: parseLintCancelRequest }),
  'lintAudits:plan': object({ ...project, request: parseLintPlanRequest }),
  'lintAudits:apply': object({ ...project, request: parseLintApplyRequest }),
  'lintAudits:revert': object({ ...project, request: parseLintRevertRequest }),
} as const;

export interface LintAuditsResults {
  readonly 'lintAudits:status': LintResult<LintAuditsStatus>;
  readonly 'lintAudits:run': LintResult<LintRun>;
  readonly 'lintAudits:cancel': LintResult<{ readonly cancelled: boolean }>;
  readonly 'lintAudits:plan': LintResult<LintPlan>;
  readonly 'lintAudits:apply': LintResult<LintApplied>;
  readonly 'lintAudits:revert': LintResult<LintApplied>;
}
