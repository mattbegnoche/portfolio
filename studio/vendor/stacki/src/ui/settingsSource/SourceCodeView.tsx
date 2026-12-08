import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import type { Digest } from '../../../shared/core/brand';
import { useTranslate } from '../../lib/i18n/useTranslate';
import CodeEditor from '../CodeEditor';
import { languageFor, type CodeLanguage } from '../codeHighlight';
import { Skeleton, SkeletonRows } from '../Skeleton';
import { SeoChip } from '../seo/SeoFrame';
import './settingsSource.css';

const EDITABLE = [EditorView.lineWrapping];
const READ_ONLY = [EditorView.lineWrapping, EditorState.readOnly.of(true), EditorView.editable.of(false)];

export function sourceLanguage(file: string): CodeLanguage {
  if (/(^|\/)(_redirects|\.htaccess)$/.test(file)) {
    return 'robots';
  }
  return languageFor(file) ?? 'typescript';
}

export interface SourceText {
  readonly file: string;
  readonly text: string;
  readonly revision: Digest;
  readonly writable: boolean;
}

export interface SourceCodeViewProps {
  readonly read: () => Promise<SourceText | undefined>;
  readonly save: (revision: Digest, text: string) => Promise<boolean>;
  readonly revision: string;
  readonly onDirtyChange: (dirty: boolean) => void;
}

export function SourceCodeView({ read, save, revision, onDirtyChange }: SourceCodeViewProps) {
  const translate = useTranslate();
  const [source, setSource] = useState<SourceText | undefined>(undefined);
  const [draft, setDraft] = useState<{ readonly from: SourceText; readonly text: string } | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const readRef = useRef(read);
  readRef.current = read;
  useEffect(() => {
    let current = true;
    readRef.current().then(
      (found) => {
        if (current && found !== undefined) {
          setSource(found);
        }
      },
      (failure: unknown) => console.warn('Reading the source failed.', failure),
    );
    return () => {
      current = false;
    };
  }, [revision]);
  const text = draft?.text ?? source?.text;
  const dirty = draft !== undefined && draft.text !== draft.from.text;
  const writable = source?.writable === true;
  const report = useRef(onDirtyChange);
  report.current = onDirtyChange;
  useEffect(() => {
    report.current(dirty);
    return () => report.current(false);
  }, [dirty]);

  const commit = useCallback(async (): Promise<void> => {
    if (draft === undefined || !dirty || !writable || busy) {
      return;
    }
    setBusy(true);
    try {
      if (await save(draft.from.revision, draft.text)) {
        setDraft(undefined);
      }
    } finally {
      setBusy(false);
    }
  }, [draft, dirty, writable, busy, save]);
  const keys = (event: KeyboardEvent): void => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      void commit();
    }
  };

  return (
    <div className="seo-code source-code" onKeyDown={keys}>
      <div className="seo-code-bar">
        <span className="seo-code-name">{source?.file}</span>
        {source !== undefined && !source.writable && <SeoChip label={translate('settingsSource.readOnly')} help={translate('settingsSource.readOnlyHelp')} />}
      </div>
      {text === undefined || source === undefined ? (
        <SkeletonRows count={8} row={(width) => <Skeleton width={`${width}%`} />} />
      ) : (
        <div className="seo-code-editor" aria-label={translate('settingsSource.label', { file: source.file })}>
          <CodeEditor
            key={`${source.file}:${writable ? 'edit' : 'read'}`}
            language={sourceLanguage(source.file)}
            indentation="spaces"
            value={text.replaceAll('\r\n', '\n')}
            extensions={writable ? EDITABLE : READ_ONLY}
            onChange={(next: string) => {
              const from = draft?.from ?? source;
              const windows = from.text.includes('\r\n') && !/(^|[^\r])\n/.test(from.text);
              setDraft({ from, text: windows ? next.replaceAll('\n', '\r\n') : next });
            }}
          />
        </div>
      )}
      {writable && (
        <div className="seo-actions">
          <button type="button" className="ghost" disabled={!dirty} onClick={() => setDraft(undefined)}>
            {translate('settingsSource.revert')}
          </button>
          <button type="button" className="primary" disabled={!dirty || busy} onClick={() => void commit()}>
            {translate('settingsSource.save')}
          </button>
        </div>
      )}
    </div>
  );
}
