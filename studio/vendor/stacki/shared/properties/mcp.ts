import { assert } from '../core/assert';
import { digest, optional, record, text } from '../core/boundary';
import type { Digest } from '../core/brand';
import type { Result } from '../core/result';
import { AGENT_IDS, parseAgentId, type AgentId } from './ai/agentIds';
import {
  MCP_LIMITS,
  MCP_PROBLEM_CODES,
  isMcpServerName,
  parseMcpServerConfig,
  type McpPairSummary,
  type McpProblem,
  type McpServerConfig,
  type McpServerSummary,
} from './mcpConfig';

export const MCP_ERROR_CODES = [
  'changed',
  'name-taken',
  'not-found',
  'invalid-name',
  'invalid',
  'limit',
  'unreadable',
  'too-large',
  'not-text',
  'denied',
  'filesystem',
  'unmappable',
  'codex-unavailable',
  'codex-unsupported',
] as const;
export type McpErrorCode = (typeof MCP_ERROR_CODES)[number];

export interface McpError {
  readonly code: McpErrorCode;
  readonly message: string;
}

export type McpResult<T> = Result<T, McpError>;

export type McpServerItem =
  | { readonly name: string; readonly status: 'server'; readonly summary: McpServerSummary }
  | { readonly name: string; readonly status: 'invalid'; readonly problem: McpProblem };

export interface McpListing {
  readonly revision: Digest;
  readonly exists: boolean;
  readonly servers: readonly McpServerItem[];
}

export interface McpText {
  readonly revision: Digest;
  readonly exists: boolean;
  readonly text: string;
}

export type McpCodexState =
  | { readonly state: 'missing' }
  | { readonly state: 'unavailable'; readonly code: Extract<McpErrorCode, 'unreadable' | 'too-large' | 'not-text' | 'denied' | 'codex-unsupported'> }
  | { readonly state: 'ready'; readonly revision: Digest; readonly servers: readonly McpServerItem[] };

export type McpChange =
  | { readonly kind: 'add'; readonly name: string; readonly config: McpServerConfig }
  | { readonly kind: 'update'; readonly name: string; readonly config: McpServerConfig }
  | { readonly kind: 'remove'; readonly name: string };

export type McpCodexChange = { readonly kind: 'put'; readonly name: string } | { readonly kind: 'remove'; readonly name: string };

const CODEX_UNAVAILABLE_CODES = ['unreadable', 'too-large', 'not-text', 'denied', 'codex-unsupported'] as const;

export function parseMcpServerName(input: unknown): string {
  const name = text(input);
  if (!isMcpServerName(name)) {
    throw new Error('MCP: expected a server name');
  }
  return name;
}

function parseConfigField(input: unknown): McpServerConfig {
  const parsed = parseMcpServerConfig(input, 'config');
  if (!parsed.ok) {
    throw new Error('MCP: expected a server configuration');
  }
  return parsed.value;
}

export function parseMcpChange(input: unknown): McpChange {
  const fields = record(input);
  const kind = fields['kind'];
  if (kind === 'add' || kind === 'update') {
    return { kind, name: parseMcpServerName(fields['name']), config: parseConfigField(fields['config']) };
  }
  if (kind === 'remove') {
    return { kind, name: parseMcpServerName(fields['name']) };
  }
  throw new Error('MCP: unknown change');
}

export function parseMcpCodexChange(input: unknown): McpCodexChange {
  const fields = record(input);
  const kind = fields['kind'];
  if (kind === 'put' || kind === 'remove') {
    return { kind, name: parseMcpServerName(fields['name']) };
  }
  throw new Error('MCP: unknown Codex change');
}

export function parseMcpTextInput(input: unknown): string {
  if (typeof input !== 'string' || input.length > MCP_LIMITS.fileBytesMax) {
    throw new Error('MCP: expected file text within the limit');
  }
  return input;
}

export const parseMcpRevision = digest;

export function parseMcpListing(input: unknown): McpListing {
  const fields = record(input);
  const servers = fields['servers'];
  if (!Array.isArray(servers) || servers.length > MCP_LIMITS.serversMax) {
    throw new Error('MCP: expected a bounded server list');
  }
  const exists = fields['exists'];
  if (typeof exists !== 'boolean') {
    throw new Error('MCP: expected a presence flag');
  }
  return { revision: digest(fields['revision']), exists, servers: servers.map(parseServerItem) };
}

export function parseMcpText(input: unknown): McpText {
  const fields = record(input);
  const exists = fields['exists'];
  if (typeof exists !== 'boolean') {
    throw new Error('MCP: expected a presence flag');
  }
  return { revision: digest(fields['revision']), exists, text: parseMcpTextInput(fields['text']) };
}

export function parseMcpConfigReply(input: unknown): McpServerConfig {
  return parseConfigField(input);
}

export function parseMcpCodexState(input: unknown): McpCodexState {
  const fields = record(input);
  const state = fields['state'];
  if (state === 'missing') {
    return { state };
  }
  if (state === 'unavailable') {
    const code = CODEX_UNAVAILABLE_CODES.find((known) => known === fields['code']);
    if (code === undefined) {
      throw new Error('MCP: unknown Codex failure');
    }
    return { state, code };
  }
  if (state === 'ready') {
    const servers = fields['servers'];
    if (!Array.isArray(servers) || servers.length > MCP_LIMITS.serversMax) {
      throw new Error('MCP: expected a bounded Codex server list');
    }
    return { state, revision: digest(fields['revision']), servers: servers.map(parseServerItem) };
  }
  throw new Error('MCP: unknown Codex state');
}

export function parseMcpResult<T>(input: unknown, parseValue: (value: unknown) => T): McpResult<T> {
  const fields = record(input);
  if (fields['ok'] === true) {
    return { ok: true, value: parseValue(fields['value']) };
  }
  if (fields['ok'] !== false) {
    throw new Error('MCP: expected a result');
  }
  const failure = record(fields['error']);
  const code = MCP_ERROR_CODES.find((known) => known === failure['code']);
  if (code === undefined) {
    throw new Error('MCP: unknown failure code');
  }
  const message = text(failure['message']);
  assert(message.length <= 200, 'An MCP failure message is short');
  return { ok: false, error: { code, message } };
}

function parseServerItem(input: unknown): McpServerItem {
  const fields = record(input);
  const name = text(fields['name']);
  if (name.length === 0 || name.length > MCP_LIMITS.nameCharsMax) {
    throw new Error('MCP: expected a server name');
  }
  if (fields['status'] === 'server') {
    return { name, status: 'server', summary: parseSummary(fields['summary']) };
  }
  if (fields['status'] === 'invalid') {
    const problem = record(fields['problem']);
    const code = MCP_PROBLEM_CODES.find((known) => known === problem['code']);
    if (code === undefined) {
      throw new Error('MCP: unknown problem code');
    }
    return { name, status: 'invalid', problem: { code, path: text(problem['path']) } };
  }
  throw new Error('MCP: unknown server status');
}

function parseSummary(input: unknown): McpServerSummary {
  const fields = record(input);
  const transport = fields['transport'];
  if (transport === 'stdio') {
    const argumentCount = fields['argumentCount'];
    if (typeof argumentCount !== 'number' || !Number.isSafeInteger(argumentCount) || argumentCount < 0 || argumentCount > MCP_LIMITS.argsMax) {
      throw new Error('MCP: expected an argument count');
    }
    return {
      transport,
      command: text(fields['command']),
      argumentCount,
      env: parsePairSummaries(fields['env']),
      secretNames: parseNames(fields['secretNames']),
    };
  }
  if (transport === 'http' || transport === 'sse') {
    return { transport, host: text(fields['host']), headers: parsePairSummaries(fields['headers']), secretNames: parseNames(fields['secretNames']) };
  }
  throw new Error('MCP: unknown transport');
}

function parsePairSummaries(input: unknown): readonly McpPairSummary[] {
  if (!Array.isArray(input) || input.length > MCP_LIMITS.pairsMax) {
    throw new Error('MCP: expected bounded pairs');
  }
  return input.map((item): McpPairSummary => {
    const fields = record(item);
    return { name: text(fields['name']), reference: optional(text)(fields['reference']) };
  });
}

function parseNames(input: unknown): readonly string[] {
  if (!Array.isArray(input) || input.length > MCP_LIMITS.pairsMax * 4) {
    throw new Error('MCP: expected bounded names');
  }
  return input.map((item) => text(item));
}


export const MCP_AUTH_STATES = [
  'none',
  'needs-sign-in',
  'connected',
  'signing-in',
  'unknown',
  'not-checked',
  'unsupported-cli',
  'blocked',
] as const;
export type McpAuthState = (typeof MCP_AUTH_STATES)[number];

export const MCP_AUTH_NOTICES = [
  'signed-in',
  'signed-out',
  'cancelled',
  'failed',
  'timed-out',
  'unsafe-page',
  'unsupported-cli',
  'blocked',
  'not-needed',
  'sign-out-failed',
  'busy',
] as const;
export type McpAuthNotice = (typeof MCP_AUTH_NOTICES)[number];

export interface McpAuthEntry {
  readonly agent: AgentId;
  readonly name: string;
  readonly state: McpAuthState;
}

export type McpAuthAction = 'check' | 'signIn' | 'reopen' | 'cancel' | 'signOut';
const ACTIONS = ['check', 'signIn', 'reopen', 'cancel', 'signOut'] as const satisfies readonly McpAuthAction[];

export type McpAuthRequest =
  { readonly kind: 'list'; readonly freshness: 'cached' | 'fresh' } | { readonly kind: McpAuthAction; readonly agent: AgentId; readonly name: string };

export interface McpAuthReply {
  readonly servers: readonly McpAuthEntry[];
  readonly notice: McpAuthNotice | undefined;
}

export interface McpAuthPush {
  readonly projectPath: string;
  readonly entry: McpAuthEntry;
  readonly notice: McpAuthNotice | undefined;
}

export const MCP_AUTH_ENTRIES_MAX = MCP_LIMITS.serversMax * AGENT_IDS.length;

export function isSignInServerName(name: string): boolean {
  assert(MCP_LIMITS.nameCharsMax > 0, 'A server name has a bound');
  return isMcpServerName(name) && !name.startsWith('-');
}

function signInServerName(input: unknown): string {
  const name = text(input);
  if (!isSignInServerName(name)) {
    throw new Error('MCP sign-in: expected a server name');
  }
  assert(!name.startsWith('-'), 'A server name is never read as an option');
  assert(name.length <= MCP_LIMITS.nameCharsMax, 'A server name is bounded');
  return name;
}

export function parseMcpAuthRequest(input: unknown): McpAuthRequest {
  const fields = record(input);
  if (fields['kind'] === 'list') {
    const freshness = fields['freshness'];
    if (freshness !== 'cached' && freshness !== 'fresh') {
      throw new Error('MCP sign-in: expected a freshness');
    }
    return { kind: 'list', freshness };
  }
  const kind = ACTIONS.find((candidate) => candidate === fields['kind']);
  if (kind === undefined) {
    throw new Error('MCP sign-in: unknown request');
  }
  return { kind, agent: parseAgentId(fields['agent']), name: signInServerName(fields['name']) };
}

function parseAuthEntry(input: unknown): McpAuthEntry {
  const fields = record(input);
  const state = MCP_AUTH_STATES.find((candidate) => candidate === fields['state']);
  if (state === undefined) {
    throw new Error('MCP sign-in: unknown state');
  }
  return { agent: parseAgentId(fields['agent']), name: signInServerName(fields['name']), state };
}

function parseNotice(input: unknown): McpAuthNotice | undefined {
  if (input === undefined) {
    return undefined;
  }
  const notice = MCP_AUTH_NOTICES.find((candidate) => candidate === input);
  if (notice === undefined) {
    throw new Error('MCP sign-in: unknown notice');
  }
  return notice;
}

export function parseMcpAuthReply(input: unknown): McpAuthReply {
  const fields = record(input);
  const servers = fields['servers'];
  if (!Array.isArray(servers) || servers.length > MCP_AUTH_ENTRIES_MAX) {
    throw new Error('MCP sign-in: expected a bounded server list');
  }
  const parsed = servers.map(parseAuthEntry);
  assert(parsed.length === servers.length, 'No entry is dropped from a reply');
  assert(parsed.length <= MCP_AUTH_ENTRIES_MAX, 'A reply stays bounded');
  return { servers: parsed, notice: parseNotice(fields['notice']) };
}

export function parseMcpAuthPush(input: unknown): McpAuthPush {
  const fields = record(input);
  return { projectPath: text(fields['projectPath']), entry: parseAuthEntry(fields['entry']), notice: parseNotice(fields['notice']) };
}
