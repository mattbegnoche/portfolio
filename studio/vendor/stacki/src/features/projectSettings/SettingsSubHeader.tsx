import type { ReactNode } from 'react';
import { useTranslate } from '../../lib/i18n/useTranslate';
import { PanelHeader } from '../../ui/PanelHeader';
import type { SettingsViewIconComponent } from '../../ui/settingsViewIcons';
import './settingsSubHeader.css';

export interface SettingsSubHeaderProps {
  readonly title: string;
  readonly Icon?: SettingsViewIconComponent | undefined;
  readonly onBack: () => void;
  readonly actions?: ReactNode;
}

export function SettingsSubHeader({ title, Icon, onBack, actions }: SettingsSubHeaderProps) {
  const translate = useTranslate();
  const lead =
    Icon === undefined ? undefined : (
      <span className="settings-sub-header-icon" aria-hidden="true">
        <Icon size={14} />
      </span>
    );
  return <PanelHeader back={{ label: translate('settings.back'), onBack }} lead={lead} title={title} actions={actions} />;
}
