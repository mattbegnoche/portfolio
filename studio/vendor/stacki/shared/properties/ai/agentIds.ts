import { assert } from '../../core/assert';

export const AGENT_IDS = ['claude', 'codex', 'gemini', 'antigravity', 'opencode'] as const;
export type AgentId = (typeof AGENT_IDS)[number];

export interface AgentDescription {
  readonly id: AgentId;
  readonly label: string;
  readonly cli: string;
  readonly signInCommand: string;
  readonly signInHint: string;
  readonly installURL: string;
  readonly signOut: 'every-source' | 'account-only' | 'none';
  readonly signInPlace: 'panel' | 'terminal';
}

export const AGENTS: Readonly<Record<AgentId, AgentDescription>> = {
  claude: {
    id: 'claude',
    label: 'Claude',
    cli: 'claude',
    signInCommand: 'claude',
    signInHint: 'Type /login, then follow the steps.',
    installURL: 'https://claude.com/product/claude-code',
    signOut: 'account-only',
    signInPlace: 'panel',
  },
  codex: {
    id: 'codex',
    label: 'Codex',
    cli: 'codex',
    signInCommand: 'codex login',
    signInHint: 'Follow the steps in your browser.',
    installURL: 'https://developers.openai.com/codex/cli',
    signOut: 'every-source',
    signInPlace: 'panel',
  },
  gemini: {
    id: 'gemini',
    label: 'Gemini',
    cli: 'gemini',
    signInCommand: 'gemini',
    signInHint: 'Type /auth, then follow the steps.',
    installURL: 'https://geminicli.com',
    signOut: 'account-only',
    signInPlace: 'panel',
  },
  antigravity: {
    id: 'antigravity',
    label: 'Antigravity',
    cli: 'agy',
    signInCommand: 'agy',
    signInHint: 'Follow the steps in your browser.',
    installURL: 'https://antigravity.google/docs/getting-started',
    signOut: 'none',
    signInPlace: 'panel',
  },
  opencode: {
    id: 'opencode',
    label: 'OpenCode',
    cli: 'opencode',
    signInCommand: 'opencode auth login',
    signInHint: 'Pick a provider, then follow the steps.',
    installURL: 'https://opencode.ai/docs/',
    signOut: 'none',
    signInPlace: 'terminal',
  },
};

export const DEFINITION_PROVIDERS = ['claude', 'codex'] as const satisfies readonly AgentId[];
export type DefinitionProvider = (typeof DEFINITION_PROVIDERS)[number];

export function parseDefinitionProvider(input: unknown): DefinitionProvider {
  const found = DEFINITION_PROVIDERS.find((id) => id === input);
  if (found === undefined) {
    throw new Error('DefinitionProvider: unknown provider');
  }
  return found;
}

export function isDefinitionProvider(agent: AgentId): agent is DefinitionProvider {
  return DEFINITION_PROVIDERS.some((id) => id === agent);
}

export function parseAgentId(input: unknown): AgentId {
  const found = AGENT_IDS.find((id) => id === input);
  if (found === undefined) {
    throw new Error('AgentId: unknown agent');
  }
  assert(AGENTS[found].id === found, 'AgentId: every id has its description');
  return found;
}

export function agentLabel(id: AgentId): string {
  const label = AGENTS[id].label;
  assert(label.length > 0, 'agentLabel: every agent has a label');
  assert(!label.endsWith(' Code'), 'agentLabel: the panel names the product ("Claude"), not the CLI');
  return label;
}
