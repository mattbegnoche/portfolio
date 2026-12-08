import { list, object, pathText, record, text } from '../core/boundary';
import { DEEP_LINK_REJECTIONS, parsePage, type DeepLinkPage, type DeepLinkRejection } from './deepLink';
import { parseFolderOpenChoice, type FolderOpenChoice } from './folderOpen';

export const DEEP_LINK_CHANNEL_LIMITS = {
  messagesMax: 2,
  labelCharsMax: 512,
} as const satisfies Record<string, number>;

export const DEEP_LINK_NOTICE_KINDS = ['rejected', 'unknownHost', 'queued', 'replaced', 'cooldown', 'notProject', 'noRoom'] as const;

export type DeepLinkNotice =
  | { readonly kind: 'rejected'; readonly reason: DeepLinkRejection }
  | { readonly kind: 'unknownHost'; readonly host: string }
  | { readonly kind: 'queued' }
  | { readonly kind: 'replaced' }
  | { readonly kind: 'cooldown' }
  | { readonly kind: 'notProject' }
  | { readonly kind: 'noRoom' };

export type DeepLinkOffer =
  | {
      readonly kind: 'download';
      readonly id: string;
      readonly projectName: string;
      readonly host: string;
      readonly repositoryPath: string;
      readonly branch?: string;
      readonly subfolder?: string;
      readonly destination: string;
    }
  | {
      readonly kind: 'existing';
      readonly id: string;
      readonly projectName: string;
      readonly host: string;
      readonly repositoryPath: string;
      readonly projectPath: string;
    }
  | { readonly kind: 'folder'; readonly id: string; readonly projectName: string; readonly projectPath: string };

export type DeepLinkMessage = { readonly kind: 'offer'; readonly offer: DeepLinkOffer } | { readonly kind: 'notice'; readonly notice: DeepLinkNotice };

export const DEEP_LINK_ANSWERS = ['open', 'cancel'] as const;
export type DeepLinkAnswer = (typeof DEEP_LINK_ANSWERS)[number];

export const DEEP_LINK_FAILURES = [
  'signInNeeded',
  'accessDenied',
  'offline',
  'branchMissing',
  'subfolderMissing',
  'destinationTaken',
  'timedOut',
  'gitMissing',
  'notProject',
  'downloadFailed',
] as const;
export type DeepLinkFailure = (typeof DEEP_LINK_FAILURES)[number];

export type DeepLinkOutcome =
  | { readonly kind: 'canceled' }
  | { readonly kind: 'opened'; readonly choice: FolderOpenChoice; readonly page?: DeepLinkPage }
  | { readonly kind: 'failed'; readonly reason: DeepLinkFailure }
  | { readonly kind: 'stale' };

export type ProjectOpenLink = { readonly kind: 'link'; readonly link: string } | { readonly kind: 'none' };

export function parseDeepLinkOfferId(input: unknown): string {
  const value = text(input);
  if (!/^[0-9a-f]{32}$/.test(value)) {
    throw new Error('DeepLinkOffer.id: expected 32 hex characters');
  }
  return value;
}

export function parseDeepLinkAnswerRequest(input: unknown): { readonly id: string; readonly answer: DeepLinkAnswer } {
  const fields = record(input);
  const answer = DEEP_LINK_ANSWERS.find((known) => known === fields['answer']);
  if (answer === undefined) {
    throw new Error('DeepLinkAnswer: unknown value');
  }
  return { id: parseDeepLinkOfferId(fields['id']), answer };
}

export function parseProjectOpenLinkRequest(input: unknown): { readonly page?: string } {
  return object({ page: (value: unknown) => (value === undefined ? undefined : label(value)) })(input);
}

export function parseDeepLinkMessage(input: unknown): DeepLinkMessage {
  const fields = record(input);
  if (fields['kind'] === 'offer') {
    return { kind: 'offer', offer: parseDeepLinkOffer(fields['offer']) };
  }
  if (fields['kind'] === 'notice') {
    return { kind: 'notice', notice: parseDeepLinkNotice(fields['notice']) };
  }
  throw new Error('DeepLinkMessage.kind: unknown value');
}

export function parseDeepLinkMessages(input: unknown): readonly DeepLinkMessage[] {
  const messages = list(parseDeepLinkMessage)(input);
  if (messages.length > DEEP_LINK_CHANNEL_LIMITS.messagesMax) {
    throw new Error('DeepLinkMessages: exceeds limit');
  }
  return messages;
}

export function parseDeepLinkNotice(input: unknown): DeepLinkNotice {
  const fields = record(input);
  switch (fields['kind']) {
    case 'rejected': {
      const reason = DEEP_LINK_REJECTIONS.find((known) => known === fields['reason']);
      if (reason === undefined) {
        throw new Error('DeepLinkNotice.reason: unknown value');
      }
      return { kind: 'rejected', reason };
    }
    case 'unknownHost':
      return { kind: 'unknownHost', host: label(fields['host']) };
    case 'queued':
    case 'replaced':
    case 'cooldown':
    case 'notProject':
    case 'noRoom':
      return { kind: fields['kind'] };
    default:
      throw new Error('DeepLinkNotice.kind: unknown value');
  }
}

export function parseDeepLinkOffer(input: unknown): DeepLinkOffer {
  const fields = record(input);
  const id = parseDeepLinkOfferId(fields['id']);
  const projectName = label(fields['projectName']);
  switch (fields['kind']) {
    case 'download':
      return {
        kind: 'download',
        id,
        projectName,
        host: label(fields['host']),
        repositoryPath: label(fields['repositoryPath']),
        ...(fields['branch'] === undefined ? {} : { branch: label(fields['branch']) }),
        ...(fields['subfolder'] === undefined ? {} : { subfolder: label(fields['subfolder']) }),
        destination: absolutePath(fields['destination']),
      };
    case 'existing':
      return {
        kind: 'existing',
        id,
        projectName,
        host: label(fields['host']),
        repositoryPath: label(fields['repositoryPath']),
        projectPath: absolutePath(fields['projectPath']),
      };
    case 'folder':
      return { kind: 'folder', id, projectName, projectPath: absolutePath(fields['projectPath']) };
    default:
      throw new Error('DeepLinkOffer.kind: unknown value');
  }
}

export function parseDeepLinkOutcome(input: unknown): DeepLinkOutcome {
  const fields = record(input);
  switch (fields['kind']) {
    case 'canceled':
    case 'stale':
      return { kind: fields['kind'] };
    case 'failed': {
      const reason = DEEP_LINK_FAILURES.find((known) => known === fields['reason']);
      if (reason === undefined) {
        throw new Error('DeepLinkOutcome.reason: unknown value');
      }
      return { kind: 'failed', reason };
    }
    case 'opened': {
      const choice = parseFolderOpenChoice(fields['choice']);
      const page = fields['page'] === undefined ? undefined : parseWirePage(fields['page']);
      return page === undefined ? { kind: 'opened', choice } : { kind: 'opened', choice, page };
    }
    default:
      throw new Error('DeepLinkOutcome.kind: unknown value');
  }
}

export function parseProjectOpenLink(input: unknown): ProjectOpenLink {
  const fields = record(input);
  if (fields['kind'] === 'none') {
    return { kind: 'none' };
  }
  if (fields['kind'] === 'link') {
    const link = text(fields['link']);
    if (!link.startsWith('stacki://open?')) {
      throw new Error('ProjectOpenLink.link: expected a stacki://open link');
    }
    return { kind: 'link', link };
  }
  throw new Error('ProjectOpenLink.kind: unknown value');
}

function parseWirePage(input: unknown): DeepLinkPage {
  const fields = record(input);
  const value = fields['kind'] === 'route' ? fields['route'] : fields['name'];
  const page = parsePage(label(value));
  if (!page.ok) {
    throw new Error('DeepLinkPage: not a page a link may name');
  }
  if (page.value.kind !== fields['kind']) {
    throw new Error('DeepLinkPage.kind: does not match its value');
  }
  return page.value;
}

function label(input: unknown): string {
  const value = text(input);
  if (value.length === 0) {
    throw new Error('DeepLink label: expected non-empty string');
  }
  if (value.length > DEEP_LINK_CHANNEL_LIMITS.labelCharsMax) {
    throw new Error('DeepLink label: exceeds limit');
  }
  return value;
}

function absolutePath(input: unknown): string {
  const value = pathText(input);
  if (value.startsWith('/')) {
    return value;
  }
  if (/^[A-Za-z]:[\\/]/.test(value)) {
    return value;
  }
  throw new Error('DeepLink path: expected an absolute path');
}
