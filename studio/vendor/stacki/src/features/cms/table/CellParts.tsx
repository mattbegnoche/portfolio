import type { ReactNode } from 'react';
import { useTranslate } from '../../../lib/i18n/useTranslate';
import { TABLE_LIMITS } from './tableLimits';

export function PreviewText(props: { readonly text: string; readonly dim?: boolean | undefined }) {
  const line = props.text.replace(/\s+/g, ' ').trim().slice(0, TABLE_LIMITS.previewCharsMax);
  if (line === '') {
    return <EmptyCell />;
  }
  return <span className={`cms-table-text${props.dim === true ? ' is-dim' : ''}`}>{line}</span>;
}

export function EmptyCell() {
  return <span className="cms-table-empty-value" aria-hidden="true" />;
}

export function Chips(props: { readonly labels: readonly ReactNode[]; readonly count: number }) {
  const translate = useTranslate();
  if (props.count === 0) {
    return <EmptyCell />;
  }
  const shown = props.labels.slice(0, TABLE_LIMITS.previewChipsMax);
  const more = props.count - shown.length;
  return (
    <span className="cms-table-chips">
      {shown.map((label, index) => (
        <span key={index} className="cms-table-chip">
          {label}
        </span>
      ))}
      {more > 0 && <span className="cms-table-chip is-more">{translate('cms.table.more', { count: more })}</span>}
    </span>
  );
}

export function CountCell(props: { readonly count: number }) {
  const translate = useTranslate();
  if (props.count === 0) {
    return <EmptyCell />;
  }
  return <span className="cms-table-chip is-count">{translate('cms.itemCount', { count: props.count })}</span>;
}

export function SwitchCell(props: { readonly on: boolean }) {
  const translate = useTranslate();
  return (
    <span
      className={`cms-table-switch${props.on ? ' is-on' : ''}`}
      role="img"
      aria-label={translate(props.on ? 'cmsRemote.common.yes' : 'cmsRemote.common.no')}
    >
      <span className="cms-table-switch-knob" />
    </span>
  );
}

export function ColorCell(props: { readonly color: string }) {
  if (props.color.trim() === '') {
    return <EmptyCell />;
  }
  return (
    <span className="cms-table-color">
      <span className="cms-table-swatch" style={{ background: props.color }} />
      <span className="cms-table-text">{props.color}</span>
    </span>
  );
}

export function plainText(html: string): string {
  return html
    .slice(0, TABLE_LIMITS.previewCharsMax * 8)
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(nbsp|amp|lt|gt);/g, (_entity: string, name: string) => PLAIN_ENTITIES[name] ?? '');
}

const PLAIN_ENTITIES: Readonly<Record<string, string>> = { nbsp: ' ', amp: '&', lt: '<', gt: '>' };
