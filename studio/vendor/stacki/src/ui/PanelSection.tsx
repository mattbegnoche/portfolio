import type { ReactNode } from 'react';
import { ChevronDownIcon, ChevronRightIcon } from './Icons';
import './panelSection.css';

export interface PanelSectionProps {
  readonly id: string;
  readonly title: string;
  readonly icon: ReactNode;
  readonly count: number;
  readonly open: boolean;
  readonly onToggle: () => void;
  readonly actions?: ReactNode;
  readonly children: ReactNode;
}

export function PanelSection({ id, title, icon, count, open, onToggle, actions, children }: PanelSectionProps) {
  return (
    <section className="panel-block" data-panel-section={id} aria-label={title}>
      <div className="panel-block-head">
        <button type="button" className="panel-block-toggle" aria-expanded={open} onClick={onToggle}>
          <span className="panel-block-chevron">{open ? <ChevronDownIcon size={10} /> : <ChevronRightIcon size={10} />}</span>
          <span className="panel-block-icon" aria-hidden="true">
            {icon}
          </span>
          <span className="panel-block-title">{title}</span>
          {count > 0 && <span className="panel-block-count">{count}</span>}
        </button>
        <div className="panel-block-actions">{actions}</div>
      </div>
      {open && (
        <div className="panel-block-body" role="tree" aria-label={title}>
          {children}
        </div>
      )}
    </section>
  );
}

export function PanelSectionAction({ label, icon, onClick }: { readonly label: string; readonly icon: ReactNode; readonly onClick: () => void }) {
  return (
    <button type="button" className="ghost" data-tooltip={label} aria-label={label} onClick={onClick}>
      {icon}
    </button>
  );
}

export function PanelSectionNote({ children, role }: { readonly children: ReactNode; readonly role?: 'alert' | 'status' }) {
  return (
    <div className="panel-block-note" role={role}>
      {children}
    </div>
  );
}
