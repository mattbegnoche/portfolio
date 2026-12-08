import type { Data } from '../../core/boundary';
import type { Result } from '../../core/result';

export const LINT_TOOLS = ['eslint', 'oxlint', 'stylelint', 'lighthouse'] as const;
export type LintTool = (typeof LINT_TOOLS)[number];

export const LINT_SEVERITIES = ['error', 'warning', 'off'] as const;
export type LintSeverity = (typeof LINT_SEVERITIES)[number];
export type LintFindingSeverity = Exclude<LintSeverity, 'off'>;

export const LINT_PRIORITIES = ['high', 'medium', 'low'] as const;
export type LintPriority = (typeof LINT_PRIORITIES)[number];

export const LINT_CATEGORIES = ['accessibility', 'seo', 'performance', 'best-practices', 'css', 'code'] as const;
export type LintCategory = (typeof LINT_CATEGORIES)[number];

export const LINT_AUDIT_ICONS = [
  'droplet',
  'text',
  'ruler',
  'variable',
  'layers',
  'tag',
  'braces',
  'image',
  'link',
  'globe',
  'hash',
  'heading',
  'contrast',
  'form',
  'accessibility',
  'placeholder',
  'star',
  'chart',
  'gauge',
  'block',
  'file',
  'hide',
  'clock',
  'target',
] as const;
export type LintAuditIcon = (typeof LINT_AUDIT_ICONS)[number];

export const LINT_DATA_FORMATS = ['json', 'yaml', 'package-json', 'jsonc', 'vite-lint'] as const;
export type LintDataFormat = (typeof LINT_DATA_FORMATS)[number];

export type LintSettingSource =
  | { readonly kind: 'data'; readonly file: string; readonly format: LintDataFormat }
  | { readonly kind: 'stacki'; readonly file: string }
  | { readonly kind: 'code'; readonly file: string };

export interface LintAudit {
  readonly tool: LintTool;
  readonly ruleId: string;
  readonly plugin?: string;
  readonly severity: LintSeverity;
  readonly enabled: boolean;
  readonly options: readonly Data[];
  readonly source: LintSettingSource;
  readonly category: LintCategory;
  readonly icon: LintAuditIcon;
  readonly priority: LintPriority;
  readonly title: string;
  readonly description?: string;
  readonly docsUrl?: string;
  readonly fixable: boolean;
  readonly recommendedId?: string;
}

export interface LintFinding {
  readonly tool: LintTool;
  readonly ruleId: string;
  readonly severity: LintFindingSeverity;
  readonly message: string;
  readonly file?: string;
  readonly line?: number;
  readonly column?: number;
  readonly endLine?: number;
  readonly endColumn?: number;
  readonly fixable: boolean;
  readonly page?: string;
  readonly selector?: string;
  readonly snippet?: string;
  readonly measured?: string;
  readonly category: LintCategory;
  readonly icon: LintAuditIcon;
  readonly docsUrl?: string;
}

export interface LintPackage {
  readonly name: string;
  readonly version: string;
}

export interface LintInstallPlan {
  readonly manager: LintPackageManager;
  readonly section: 'devDependencies';
  readonly packages: readonly LintPackage[];
  readonly command: string;
}

export interface LintWiring {
  readonly file: string;
  readonly managedFile: string;
  readonly snippet: string;
  readonly mode: 'apply' | 'manual';
  readonly change?: LintFileChange;
}

export type LintToolSetup =
  | { readonly state: 'not-installed'; readonly configFile?: string; readonly install: LintInstallPlan }
  | { readonly state: 'no-config'; readonly version: string }
  | {
      readonly state: 'configured';
      readonly version: string;
      readonly configFile: string;
      readonly managedFile?: string;
      readonly readOnly?: LintReadOnlyReason;
    }
  | {
      readonly state: 'needs-wiring';
      readonly version: string;
      readonly configFile: string;
      readonly wiring: LintWiring;
    }
  | {
      readonly state: 'needs-update';
      readonly version: string;
      readonly configFile: string;
      readonly managedFile: string;
      readonly recommendedIds: readonly string[];
      readonly missingPackages: readonly LintPackage[];
    }
  | { readonly state: 'needs-chrome'; readonly version: string; readonly configFile?: string }
  | { readonly state: 'config-error'; readonly version: string; readonly configFile?: string; readonly detail: string };
export type LintSetupState = LintToolSetup['state'];

export const LINT_READ_ONLY_REASONS = ['vite-lint-code'] as const;
export type LintReadOnlyReason = (typeof LINT_READ_ONLY_REASONS)[number];

export interface LintRecommendedState {
  readonly id: string;
  readonly tool: LintTool;
  readonly ruleId: string;
  readonly title: string;
  readonly why: string;
  readonly category: LintCategory;
  readonly icon: LintAuditIcon;
  readonly state: 'available' | 'already-set';
  readonly currentSeverity?: LintSeverity;
  readonly severity: LintFindingSeverity;
  readonly missingPackages: readonly LintPackage[];
}

export interface LintToolStatus {
  readonly tool: LintTool;
  readonly setup: LintToolSetup;
  readonly audits: readonly LintAudit[];
  readonly recommended: readonly LintRecommendedState[];
}

export interface LintAuditsStatus {
  readonly revision: string;
  readonly tools: readonly LintToolStatus[];
  readonly build: LintBuildStatus;
}

export const LINT_PACKAGE_MANAGERS = ['npm', 'pnpm', 'yarn', 'bun'] as const;
export type LintPackageManager = (typeof LINT_PACKAGE_MANAGERS)[number];

export type LintBuildGate =
  | { readonly state: 'on'; readonly script?: string; readonly removable: boolean }
  | { readonly state: 'off' }
  | { readonly state: 'partly'; readonly reason: 'script-missing' | 'pre-script-skipped'; readonly script: string }
  | {
      readonly state: 'manual';
      readonly reason: 'no-build' | 'complex-build';
      readonly script: { readonly name: string; readonly command: string; readonly exists: boolean };
      readonly run: string;
    }
  | { readonly state: 'unavailable'; readonly reason: 'not-installed' | 'no-config' | 'config-error' | 'no-package-json' };
export type LintBuildGateState = LintBuildGate['state'];

export const LINT_GATE_TOOLS = ['eslint', 'stylelint', 'lighthouse'] as const satisfies readonly LintTool[];
export type LintGateTool = (typeof LINT_GATE_TOOLS)[number];

export interface LintBuildStatus {
  readonly manager: LintPackageManager;
  readonly gates: Readonly<Record<LintGateTool, LintBuildGate>>;
}

export type LintRunScope = { readonly kind: 'project' } | { readonly kind: 'file'; readonly file: string };

export type LintSeverityChoices = Readonly<Record<string, LintFindingSeverity>>;

export type LintOperation =
  | {
      readonly kind: 'add-recommended';
      readonly tool: LintTool;
      readonly ids: readonly string[];
      readonly severities?: LintSeverityChoices;
    }
  | { readonly kind: 'set-severity'; readonly tool: LintTool; readonly ruleId: string; readonly severity: LintSeverity }
  | { readonly kind: 'set-options'; readonly tool: LintTool; readonly ruleId: string; readonly options: readonly Data[] }
  | {
      readonly kind: 'add-rule';
      readonly tool: LintTool;
      readonly ruleId: string;
      readonly severity: LintFindingSeverity;
      readonly options: readonly Data[];
    }
  | { readonly kind: 'remove-rule'; readonly tool: LintTool; readonly ruleId: string }
  | { readonly kind: 'install'; readonly tool: LintTool; readonly recommendedIds: readonly string[] }
  | { readonly kind: 'set-build-gate'; readonly tool: LintGateTool; readonly gate: 'on' | 'off' };
export type LintOperationKind = LintOperation['kind'];

export interface LintFileChange {
  readonly file: string;
  readonly line: number;
  readonly removed: readonly string[];
  readonly added: readonly string[];
  readonly more: number;
  readonly created: boolean;
}

export interface LintSkipped {
  readonly ruleId: string;
  readonly reason: 'already-set';
  readonly severity: LintSeverity;
}

export interface LintPlan {
  readonly operation: LintOperation;
  readonly revision: string;
  readonly digest: string;
  readonly changes: readonly LintFileChange[];
  readonly skipped: readonly LintSkipped[];
  readonly wiring?: LintWiring;
  readonly install?: LintInstallPlan;
  readonly kept?: readonly LintKeptScript[];
}

export interface LintKeptScript {
  readonly script: string;
  readonly reason: 'changed' | 'used';
}

export const LINT_ERROR_CODES = [
  'no-project',
  'changed',
  'plan-changed',
  'not-installed',
  'no-config',
  'needs-chrome',
  'needs-wiring',
  'set-in-code',
  'unknown-rule',
  'unknown-recommended',
  'nothing-to-do',
  'unreadable',
  'unsupported',
  'timeout',
  'cancelled',
  'failed',
  'output-invalid',
  'node-missing',
  'install-failed',
  'undo-gone',
  'filesystem',
] as const;
export type LintErrorCode = (typeof LINT_ERROR_CODES)[number];

export interface LintError {
  readonly code: LintErrorCode;
  readonly detail?: string;
}

export type LintResult<T> = Result<T, LintError>;

export interface LintRun {
  readonly tool: LintTool;
  readonly scope: LintRunScope;
  readonly runId: number;
  readonly findings: readonly LintFinding[];
  readonly fileCount: number;
  readonly tookMs: number;
}

export interface LintApplied {
  readonly status: LintAuditsStatus;
  readonly undo?: string;
}
