import { useEffect, useState } from 'react';
import type { ManagedVariable, StaticValue } from '../../../../shared/engine/frontmatterManager/managerTypes';
import { quoted } from '../../../../shared/engine/frontmatterManager/valueEdit';
import { FRONTMATTER_MANAGER_LIMITS } from '../../../../shared/engine/frontmatterManager/managerLimits';
import { CodeInline } from '../../../ui/CodeBlock';
import { Switch } from '../../../ui/Switch';
import { assert } from '../../../../shared/core/assert';
import ListField from '../ListField';
import ObjectField from '../ObjectField';

export interface VariableFieldProps {
  readonly variable: ManagedVariable;
  readonly source: string;
  readonly projectPath: string | undefined;
  readonly filePath: string | undefined;
  readonly pageSource: string;
  readonly disabled: boolean;
  readonly onChange: (text: string) => void;
}

export default function VariableField(props: VariableFieldProps) {
  const { variable } = props;
  assert(variable.value.kind === 'data', 'VariableField draws data; a code value is drawn on its row');
  assert(props.source.length <= FRONTMATTER_MANAGER_LIMITS.frontmatterCharsMax, 'VariableField: the value is bounded');
  const value = variable.value.value;
  switch (value.kind) {
    case 'string':
      return <TextValue value={value} disabled={props.disabled} label={variable.name} onChange={props.onChange} />;
    case 'number':
      return <NumberValue value={value.value} disabled={props.disabled} label={variable.name} onChange={props.onChange} />;
    case 'boolean':
      return (
        <span className="fm-row-switch">
          <Switch label={variable.name} checked={value.value} disabled={props.disabled} onToggle={() => props.onChange(value.value ? 'false' : 'true')} />
        </span>
      );
    case 'null':
      return <CodeInline text="null" language="javascript" className="fm-value-null" />;
    case 'array':
      return (
        <ListField
          value={props.source}
          disabled={props.disabled}
          projectPath={props.projectPath}
          filePath={absoluteFile(props.projectPath, props.filePath)}
          dataContext={{
            frontmatter: props.pageSource,
            imports: props.pageSource,
            projectPath: props.projectPath,
            filePath: absoluteFile(props.projectPath, props.filePath),
          }}
          itemsMax={FRONTMATTER_MANAGER_LIMITS.valueEntriesMax}
          onChange={(text) => props.onChange(text)}
        />
      );
    case 'object':
      return <ObjectField value={props.source} onChange={(text) => props.onChange(text)} />;
    case 'reference':
    case 'expression':
      return <CodeInline text={props.source} language="typescript" className="fm-value-null" />;
    default: {
      const exhaustive: never = value;
      return exhaustive;
    }
  }
}

function TextValue(props: {
  readonly value: Extract<StaticValue, { readonly kind: 'string' }>;
  readonly disabled: boolean;
  readonly label: string;
  readonly onChange: (text: string) => void;
}) {
  const [draft, setDraft] = useState(props.value.value);
  useEffect(() => setDraft(props.value.value), [props.value.value]);
  const commit = (): void => {
    if (draft !== props.value.value) {
      props.onChange(quoted(draft, props.value.quote));
    }
  };
  return (
    <input
      className="fm-value-input"
      aria-label={props.label}
      value={draft}
      disabled={props.disabled}
      maxLength={FRONTMATTER_MANAGER_LIMITS.valueCharsMax}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          commit();
        }
      }}
    />
  );
}

function NumberValue(props: { readonly value: number; readonly disabled: boolean; readonly label: string; readonly onChange: (text: string) => void }) {
  const [draft, setDraft] = useState(String(props.value));
  useEffect(() => setDraft(String(props.value)), [props.value]);
  const commit = (): void => {
    const next = Number(draft);
    if (draft.trim() !== '' && Number.isFinite(next) && next !== props.value) {
      props.onChange(String(next));
    } else {
      setDraft(String(props.value));
    }
  };
  return (
    <input
      type="number"
      className="fm-value-input"
      aria-label={props.label}
      value={draft}
      disabled={props.disabled}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          commit();
        }
      }}
    />
  );
}

function absoluteFile(projectPath: string | undefined, filePath: string | undefined): string | undefined {
  if (filePath === undefined || projectPath === undefined) {
    return filePath;
  }
  if (filePath.startsWith('/') || /^[A-Za-z]:[\\/]/.test(filePath)) {
    return filePath;
  }
  return `${projectPath.replace(/[\\/]+$/, '')}/${filePath}`;
}
