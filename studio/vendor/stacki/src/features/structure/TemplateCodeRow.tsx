import { useTranslate } from '../../lib/i18n/useTranslate';
import { CodeIcon } from '../../ui/Icons';
import React from 'react';
import type { TemplateCode, TemplateCodeName } from '../../../shared/page/templateCodeTypes';
import './templateCodeRow.css';
import { templateCodeNamesText, templateCodeRowId, templateCodeTip, type TemplateCodeOwner } from '../../editor/templateCodeRow';
import { assert } from '../../../shared/core/assert';

const SUMMARY_NAMES_MAX = 4;

export function TemplateCodeRow(props: {
  readonly ownerId: string;
  readonly host: TemplateCodeOwner;
  readonly code: TemplateCode;
  readonly depth: number;
  readonly indent: string;
  readonly selected: boolean;
  readonly onSelect: (id: string) => void;
  readonly onOpenCode: ((id: string) => void) | undefined;
}) {
  const translate = useTranslate();
  const id = templateCodeRowId(props.ownerId);
  const summary = templateCodeSummary(props.code.names);
  const tip = translate(templateCodeTip(props.host, props.code));
  return (
    <div
      className={`structure-node is-code${props.selected ? ' selected' : ''}`}
      data-code-of={props.ownerId}
      data-depth={props.depth}
      data-tooltip={tip}
      style={{ paddingInlineStart: props.indent }}
      onClick={(event) => {
        event.stopPropagation();
        props.onSelect(id);
      }}
      onDoubleClick={(event) => {
        if (props.onOpenCode === undefined) {
          return;
        }
        event.stopPropagation();
        props.onOpenCode(id);
      }}
    >
      <span className="drag-handle is-empty" aria-hidden="true" />
      <span className="icon">
        <CodeIcon size={12} />
      </span>
      <span className="label">{translate('structure.code.label')}</span>
      {summary.shown.length > 0 && (
        <span className="prop-preview" data-tooltip={summary.text}>
          {summary.shown.map((entry, index) => (
            <React.Fragment key={entry.name}>
              {index > 0 && ', '}
              {entry.name}
              {entry.type !== undefined && <span className="template-code-type">: {entry.type}</span>}
            </React.Fragment>
          ))}
          {summary.more && ', …'}
        </span>
      )}
    </div>
  );
}

export function templateCodeSummary(names: readonly TemplateCodeName[]): {
  readonly shown: readonly TemplateCodeName[];
  readonly more: boolean;
  readonly text: string;
} {
  const shown = names.slice(0, SUMMARY_NAMES_MAX);
  assert(shown.length <= SUMMARY_NAMES_MAX, 'templateCodeSummary: the summary is bounded');
  return { shown, more: names.length > shown.length, text: templateCodeNamesText(names) };
}
