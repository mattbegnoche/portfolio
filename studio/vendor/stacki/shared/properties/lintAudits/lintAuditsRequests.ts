import { data, list, record, text, type Data } from '../../core/boundary';
import { LINT_AUDITS_LIMITS } from './lintAuditsLimits';
import {
  LINT_GATE_TOOLS,
  LINT_SEVERITIES,
  LINT_TOOLS,
  type LintFindingSeverity,
  type LintOperation,
  type LintRunScope,
  type LintSeverity,
  type LintSeverityChoices,
  type LintTool,
} from './lintAuditsTypes';

export interface LintRunRequest {
  readonly tool: LintTool;
  readonly scope: LintRunScope;
  readonly deadlineMs: number;
}

export interface LintCancelRequest {
  readonly tool: LintTool;
}

export interface LintPlanRequest {
  readonly revision: string;
  readonly operation: LintOperation;
}

export interface LintApplyRequest extends LintPlanRequest {
  readonly plan: string;
  readonly wiring?: 'approved';
}

export interface LintRevertRequest {
  readonly token: string;
  readonly direction: 'undo' | 'redo';
}

export function parseLintTool(input: unknown): LintTool {
  const tool = LINT_TOOLS.find((candidate) => candidate === input);
  if (tool === undefined) {
    throw new Error('Lint audits: unknown tool');
  }
  return tool;
}

export function parseLintSeverity(input: unknown): LintSeverity {
  const severity = LINT_SEVERITIES.find((candidate) => candidate === input);
  if (severity === undefined) {
    throw new Error('Lint audits: unknown severity');
  }
  return severity;
}

function findingSeverity(input: unknown): LintFindingSeverity {
  const severity = parseLintSeverity(input);
  if (severity === 'off') {
    throw new Error('Lint audits: a rule is added switched on');
  }
  return severity;
}

export function parseLintRuleId(input: unknown): string {
  const value = text(input);
  if (value.length === 0) {
    throw new Error('Lint audits: a rule id is not empty');
  }
  if (/[\s\u0000-\u001f\u007f]/.test(value)) {
    throw new Error('Lint audits: a rule id is one word');
  }
  return value;
}

function recommendedId(input: unknown): string {
  const value = text(input);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)) {
    throw new Error('Lint audits: a recommended id is lower-case words joined by dashes');
  }
  return value;
}

function recommendedIds(input: unknown): readonly string[] {
  const ids = list(recommendedId)(input);
  if (new Set(ids).size !== ids.length) {
    throw new Error('Lint audits: a recommended id is named once');
  }
  return ids;
}

function severityChoices(input: unknown, ids: readonly string[]): LintSeverityChoices {
  const value = record(input);
  const choices: Record<string, LintFindingSeverity> = {};
  for (const [id, severity] of Object.entries(value)) {
    if (!ids.includes(recommendedId(id))) {
      throw new Error('Lint audits: a severity is chosen only for an audit the add names');
    }
    choices[id] = findingSeverity(severity);
  }
  return choices;
}

function options(input: unknown): readonly Data[] {
  return list(data)(input);
}

export function parseLintProjectFile(input: unknown): string {
  const value = text(input);
  if (value.length === 0) {
    throw new Error('Lint audits: a file is named');
  }
  if (value.includes('\0') || value.includes('\\') || value.startsWith('/') || /^[A-Za-z]:/.test(value)) {
    throw new Error('Lint audits: a file is project-relative and /-separated');
  }
  if (value.split('/').some((part) => part === '..' || part === '.' || part === '')) {
    throw new Error('Lint audits: a file stays inside the project');
  }
  return value;
}

function scope(input: unknown): LintRunScope {
  const value = record(input);
  const kind = value['kind'];
  if (kind === 'project') {
    return { kind };
  }
  if (kind === 'file') {
    return { kind, file: parseLintProjectFile(value['file']) };
  }
  throw new Error('Lint audits: a run reads the project or one file');
}

function deadline(input: unknown): number {
  if (typeof input !== 'number' || !Number.isSafeInteger(input)) {
    throw new Error('Lint audits: a deadline is whole milliseconds');
  }
  if (input < LINT_AUDITS_LIMITS.deadlineMsMin) {
    throw new Error('Lint audits: a deadline leaves the tool time to start');
  }
  if (input > LINT_AUDITS_LIMITS.deadlineMsMax) {
    throw new Error('Lint audits: a deadline is at most half an hour');
  }
  return input;
}

function token(input: unknown): string {
  const value = text(input);
  if (!/^[0-9a-f-]{8,64}$/.test(value)) {
    throw new Error('Lint audits: an undo token is the one main gave');
  }
  return value;
}

function digestText(input: unknown): string {
  const value = text(input);
  if (!/^[0-9a-f]{64}$/.test(value)) {
    throw new Error('Lint audits: a revision or plan digest is a sha-256');
  }
  return value;
}

export function parseLintOperation(input: unknown): LintOperation {
  const value = record(input);
  const tool = parseLintTool(value['tool']);
  const kind = value['kind'];
  switch (kind) {
    case 'add-recommended': {
      const ids = recommendedIds(value['ids']);
      if (ids.length === 0) {
        throw new Error('Lint audits: add names at least one recommended audit');
      }
      const severities = value['severities'];
      return severities === undefined ? { kind, tool, ids } : { kind, tool, ids, severities: severityChoices(severities, ids) };
    }
    case 'set-severity':
      return { kind, tool, ruleId: parseLintRuleId(value['ruleId']), severity: parseLintSeverity(value['severity']) };
    case 'set-options':
      return { kind, tool, ruleId: parseLintRuleId(value['ruleId']), options: options(value['options']) };
    case 'add-rule':
      return { kind, tool, ruleId: parseLintRuleId(value['ruleId']), severity: findingSeverity(value['severity']), options: options(value['options']) };
    case 'remove-rule':
      return { kind, tool, ruleId: parseLintRuleId(value['ruleId']) };
    case 'install':
      return { kind, tool, recommendedIds: recommendedIds(value['recommendedIds']) };
    case 'set-build-gate': {
      const gate = value['gate'];
      if (gate !== 'on' && gate !== 'off') {
        throw new Error('Lint audits: the build step is turned on or off');
      }
      const gated = LINT_GATE_TOOLS.find((candidate) => candidate === tool);
      if (gated === undefined) {
        throw new Error('Lint audits: this tool has no build step');
      }
      return { kind, tool: gated, gate };
    }
    default:
      throw new Error('Lint audits: unknown operation');
  }
}

export function parseLintRunRequest(input: unknown): LintRunRequest {
  const value = record(input);
  return { tool: parseLintTool(value['tool']), scope: scope(value['scope']), deadlineMs: deadline(value['deadlineMs']) };
}

export function parseLintCancelRequest(input: unknown): LintCancelRequest {
  return { tool: parseLintTool(record(input)['tool']) };
}

export function parseLintPlanRequest(input: unknown): LintPlanRequest {
  const value = record(input);
  return { revision: digestText(value['revision']), operation: parseLintOperation(value['operation']) };
}

export function parseLintApplyRequest(input: unknown): LintApplyRequest {
  const value = record(input);
  const wiring = value['wiring'];
  if (wiring !== undefined && wiring !== 'approved') {
    throw new Error('Lint audits: wiring is approved or left out');
  }
  const base = { revision: digestText(value['revision']), operation: parseLintOperation(value['operation']), plan: digestText(value['plan']) };
  return wiring === undefined ? base : { ...base, wiring };
}

export function parseLintRevertRequest(input: unknown): LintRevertRequest {
  const value = record(input);
  const direction = value['direction'];
  if (direction !== 'undo' && direction !== 'redo') {
    throw new Error('Lint audits: a revert is undo or redo');
  }
  return { token: token(value['token']), direction };
}
