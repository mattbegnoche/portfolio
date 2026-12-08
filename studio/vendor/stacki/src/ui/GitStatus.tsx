import type { ExplorerPath, FileGitState } from '../../shared/ipc/fileExplorer';
import { assert } from '../../shared/core/assert';
import type { MessageKey, Translator } from '../lib/i18n/localeContext';
import { useTranslate } from '../lib/i18n/useTranslate';
import TipAnchor from './TipAnchor';

export type GitMark =
  | { readonly kind: 'change'; readonly state: FileGitState; readonly from: ExplorerPath | string | undefined }
  | { readonly kind: 'contains'; readonly state: FileGitState }
  | { readonly kind: 'ignored' };

export const GIT_STATE_LETTERS = {
  conflicted: '!',
  modified: 'M',
  deleted: 'D',
  renamed: 'R',
  added: 'A',
  untracked: 'U',
} as const satisfies Record<FileGitState, string>;

const FILE_WORDS = {
  conflicted: 'workspace.files.git.conflicted',
  modified: 'workspace.files.git.modified',
  deleted: 'workspace.files.git.deleted',
  renamed: 'workspace.files.git.renamed',
  added: 'workspace.files.git.added',
  untracked: 'workspace.files.git.untracked',
} as const satisfies Record<FileGitState, MessageKey>;

const FOLDER_WORDS = {
  conflicted: 'workspace.files.git.folder.conflicted',
  modified: 'workspace.files.git.folder.modified',
  deleted: 'workspace.files.git.folder.deleted',
  renamed: 'workspace.files.git.folder.renamed',
  added: 'workspace.files.git.folder.added',
  untracked: 'workspace.files.git.folder.untracked',
} as const satisfies Record<FileGitState, MessageKey>;

export function gitTone(mark: GitMark | undefined): FileGitState | 'ignored' | undefined {
  if (mark === undefined) {
    return undefined;
  }
  return mark.kind === 'ignored' ? 'ignored' : mark.state;
}

export function gitWords(mark: GitMark, translate: Translator): string {
  switch (mark.kind) {
    case 'ignored':
      return translate('workspace.files.git.ignored');
    case 'contains':
      return translate(FOLDER_WORDS[mark.state]);
    case 'change':
      if (mark.state === 'renamed' && mark.from !== undefined) {
        return translate('workspace.files.git.renamedFrom', { from: mark.from });
      }
      return translate(FILE_WORDS[mark.state]);
    default: {
      const exhaustive: never = mark;
      return exhaustive;
    }
  }
}

export function GitStatusBadge({ mark }: { readonly mark: GitMark | undefined }) {
  const translate = useTranslate();
  if (mark === undefined || mark.kind === 'ignored') {
    return undefined;
  }
  const words = gitWords(mark, translate);
  assert(words.length > 0, 'GitStatusBadge: a mark is told in words');
  return (
    <TipAnchor text={words}>
      <span className="git-badge" data-git={mark.state} aria-hidden="true">
        {mark.kind === 'change' ? GIT_STATE_LETTERS[mark.state] : <span className="git-badge-dot" />}
      </span>
    </TipAnchor>
  );
}


const WORDS = {
  A: { word: 'git.file.new', why: 'git.file.new.why', inVersion: 'git.file.new.inVersion' },
  M: { word: 'git.file.changed', why: 'git.file.changed.why', inVersion: 'git.file.changed.inVersion' },
  D: { word: 'git.file.deleted', why: 'git.file.deleted.why', inVersion: 'git.file.deleted.inVersion' },
  R: { word: 'git.file.moved', why: 'git.file.moved.why', inVersion: 'git.file.moved.inVersion' },
  C: { word: 'git.file.copied', why: 'git.file.copied.why', inVersion: 'git.file.copied.inVersion' },
  U: { word: 'git.file.clashing', why: 'git.file.clashing.why', inVersion: 'git.file.clashing.inVersion' },
} as const satisfies Record<string, { readonly word: MessageKey; readonly why: MessageKey; readonly inVersion: MessageKey }>;

function isStatusLetter(status: string): status is keyof typeof WORDS {
  return Object.hasOwn(WORDS, status);
}

export default function FileStatus({ status, inCommit = false }: { readonly status?: string | undefined; readonly inCommit?: boolean }) {
  const translate = useTranslate();
  if (!status) {
    return undefined;
  }
  const known = isStatusLetter(status) ? WORDS[status] : undefined;
  const word = known ? translate(known.word) : status;
  const why = known ? translate(inCommit ? known.inVersion : known.why) : translate('git.file.unknownWhy', { status });
  return (
    <span className={`file-status s-${status}`} data-tooltip={why}>
      {word}
    </span>
  );
}
