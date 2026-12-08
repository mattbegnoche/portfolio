import { assert } from '../core/assert';
import { optional, record, text } from '../core/boundary';
import { err, ok, type Result } from '../core/result';
import { CLAUDE_API_KEY_LIMITS } from '../properties/ai/claudeApiKey';

export const BILLING_ACKNOWLEDGEMENT = 'billed-per-token';

export type ClaudeBillingState =
  { readonly kind: 'subscription'; readonly key: 'none' | 'saved' } | { readonly kind: 'api-key' } | { readonly kind: 'unavailable' };

export type ClaudeBillingRequest =
  | { readonly kind: 'read' }
  | { readonly kind: 'enable'; readonly acknowledgement: typeof BILLING_ACKNOWLEDGEMENT; readonly key?: string }
  | { readonly kind: 'disable' }
  | { readonly kind: 'remove' };

export const CLAUDE_BILLING_FAILURES = ['bad-key', 'no-key', 'unavailable', 'save-failed'] as const;
export type ClaudeBillingFailure = (typeof CLAUDE_BILLING_FAILURES)[number];

export type ClaudeBillingReply = Result<ClaudeBillingState, ClaudeBillingFailure>;

export function parseClaudeBillingRequest(input: unknown): ClaudeBillingRequest {
  const value = record(input);
  switch (value['kind']) {
    case 'read':
    case 'disable':
    case 'remove':
      return { kind: value['kind'] };
    case 'enable': {
      if (value['acknowledgement'] !== BILLING_ACKNOWLEDGEMENT) {
        throw new Error('billing: turning on pay-per-use needs the confirmation');
      }
      const key = optional((field: unknown) => {
        const typed = text(field);
        if (typed.length > CLAUDE_API_KEY_LIMITS.charsMax + 64) {
          throw new Error('billing.key: too long');
        }
        return typed;
      })(value['key']);
      assert(key === undefined || key.length <= CLAUDE_API_KEY_LIMITS.charsMax + 64, 'parseClaudeBillingRequest: the key is bounded');
      return key === undefined
        ? { kind: 'enable', acknowledgement: BILLING_ACKNOWLEDGEMENT }
        : { kind: 'enable', acknowledgement: BILLING_ACKNOWLEDGEMENT, key };
    }
    default:
      throw new Error('billing: unknown request');
  }
}

export function parseClaudeBillingState(input: unknown): ClaudeBillingState {
  const value = record(input);
  switch (value['kind']) {
    case 'api-key':
      return { kind: 'api-key' };
    case 'unavailable':
      return { kind: 'unavailable' };
    case 'subscription': {
      const key = value['key'] === 'saved' ? 'saved' : value['key'] === 'none' ? 'none' : undefined;
      assert(key !== undefined, 'billing state: a subscription says whether a key is saved');
      return { kind: 'subscription', key };
    }
    default:
      throw new Error('billing state: unknown kind');
  }
}

export function parseClaudeBillingReply(input: unknown): ClaudeBillingReply {
  const value = record(input);
  if (value['ok'] === true) {
    return ok(parseClaudeBillingState(value['value']));
  }
  const failure = CLAUDE_BILLING_FAILURES.find((candidate) => candidate === value['error']);
  if (failure === undefined) {
    throw new Error('billing reply: unknown failure');
  }
  return err(failure);
}

export const CLAUDE_BILLING_PAYLOADS = {
  'ai:billing': parseClaudeBillingRequest,
} as const;
