import { CodeTokens } from './CodeBlock';
import type { CodeLine } from './codeHighlight';
import { markTokens, type CharRange } from './diffWords';

export function DiffCode({
  text,
  line,
  marks,
}: {
  readonly text: string;
  readonly line: CodeLine | undefined;
  readonly marks: readonly CharRange[] | undefined;
}) {
  return (
    <span className="history-diff-code">
      {text === '' ? ' ' : marks === undefined || line === undefined ? <CodeTokens line={line} /> : <MarkedCode line={line} marks={marks} />}
    </span>
  );
}

function MarkedCode({ line, marks }: { readonly line: CodeLine; readonly marks: readonly CharRange[] }) {
  return markTokens(line, marks).map((token, index) => (
    <span key={index} className={token.marked === 'changed' ? 'code-token history-diff-word' : 'code-token'} style={token.style}>
      {token.text}
    </span>
  ));
}
