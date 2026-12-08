import { assert } from '../../shared/core/assert';
import { useTranslate } from '../lib/i18n/useTranslate';
import { CodeInline } from './CodeBlock';
import { CheckIcon, CopyIcon, FileIcon } from './Icons';
import TipAnchor from './TipAnchor';
import { useCopy } from './copyText';
import './fileChip.css';

export interface ChipFile {
  readonly path: string;
  readonly tip: string;
  readonly onOpen: (() => void) | undefined;
}

export function FileChip({ file }: { readonly file: ChipFile }) {
  const translate = useTranslate();
  const copy = useCopy();
  assert(file.path.length > 0, 'FileChip: a file has a path');
  assert(file.tip.length > 0, 'FileChip: the tip is not empty');
  const name = (
    <>
      <FileIcon size={12} />
      <CodeInline text={file.path} className="file-chip-path" />
    </>
  );
  const copyLabel = translate(copy.state === 'copied' ? 'ui.fileChip.copied' : 'ui.fileChip.copy');
  return (
    <span className="file-chip" data-file-chip={file.path}>
      <TipAnchor text={file.tip} className="file-chip-tip">
        {file.onOpen === undefined ? (
          <span className="file-chip-name" tabIndex={0}>
            {name}
          </span>
        ) : (
          <button
            type="button"
            className="file-chip-name"
            aria-label={translate('ui.fileChip.open', { file: file.path })}
            data-file-chip-open=""
            onClick={file.onOpen}
          >
            {name}
          </button>
        )}
      </TipAnchor>
      <button type="button" className="file-chip-copy" aria-label={copyLabel} data-tooltip={copyLabel} onClick={() => copy.copy(file.path)}>
        {copy.state === 'copied' ? <CheckIcon size={12} /> : <CopyIcon size={12} />}
      </button>
    </span>
  );
}
