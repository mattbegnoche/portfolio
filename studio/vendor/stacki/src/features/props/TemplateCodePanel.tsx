import { CodeBlock, CodeInline } from '../../ui/CodeBlock';
import { CodeIcon } from '../../ui/Icons';
import { PanelHeader } from '../../ui/PanelHeader';
import { useTranslate } from '../../lib/i18n/useTranslate';
import { assert } from '../../../shared/core/assert';
import { templateCodeNamesText, templateCodeTip, type TemplateCodeSelection } from '../../editor/templateCodeRow';
import './templateCode.css';

export function TemplateCodePanel({
  selection,
  onOpenCodePanel,
}: {
  readonly selection: TemplateCodeSelection;
  readonly onOpenCodePanel: (() => void) | undefined;
}) {
  const translate = useTranslate();
  const { code } = selection;
  const names = templateCodeNamesText(code.names);
  const tip = translate(templateCodeTip(selection.host, code));
  return (
    <div className="panel-section grow template-code-panel" style={{ flex: '1 1 50%', overflow: 'hidden' }}>
      <PanelHeader title={translate('props.templateCode.title')} titleHint={tip} />
      {names !== '' && (
        <div className="props-field template-code-names">
          <span className="prop-label">{translate('props.templateCode.declares')}</span>
          <CodeInline text={names} language="typescript" />
        </div>
      )}
      <div className="template-code-block">
        <CodeBlock text={dedentedCode(code.code)} language="typescript" label={translate('props.templateCode.title')} />
      </div>
      {onOpenCodePanel !== undefined && (
        <div className="props-field">
          <button className="primary template-code-edit" onClick={onOpenCodePanel}>
            <CodeIcon size={13} /> {translate('props.sources.editCode')}
          </button>
        </div>
      )}
    </div>
  );
}

export function dedentedCode(code: string): string {
  const lines = code.split('\n');
  assert(lines.length >= 1, 'dedentedCode: code has a first line');
  const indents = lines
    .slice(1)
    .filter((line) => line.trim() !== '')
    .map((line) => (line.match(/^[ \t]*/) ?? [''])[0].length);
  const shared = indents.length === 0 ? 0 : Math.min(...indents);
  assert(shared >= 0, 'dedentedCode: an indent is never negative');
  return lines.map((line, index) => (index === 0 ? line : line.slice(Math.min(shared, (line.match(/^[ \t]*/) ?? [''])[0].length)))).join('\n');
}
