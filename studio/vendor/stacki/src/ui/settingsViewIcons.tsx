import type { ComponentType } from 'react';
import type { SettingsViewId } from '../lib/settingsSections';
import { centralIcon } from './central/CentralIcon';
import {
  arrowRight as centralArrowRight,
  box as centralBox,
  font as centralFont,
  roles as centralRoles,
  toggle as centralToggle,
} from './central/centralGeometry';
import { AgentIcon, InstructionsIcon, LockIcon, PlugIcon, RobotsIcon, SitemapIcon, type IconProps } from './Icons';

export type SettingsViewIconComponent = ComponentType<Pick<IconProps, 'size'>>;

const FontIcon = centralIcon(centralFont);
const RedirectsIcon = centralIcon(centralArrowRight);
const PackagesIcon = centralIcon(centralBox);
const RolesIcon = centralIcon(centralRoles);
const ConfigIcon = centralIcon(centralToggle);

export const SETTINGS_VIEW_ICONS: Readonly<Record<SettingsViewId, SettingsViewIconComponent>> = {
  secrets: LockIcon,
  mcp: PlugIcon,
  instructions: InstructionsIcon,
  agents: AgentIcon,
  robots: RobotsIcon,
  sitemap: SitemapIcon,
  fonts: FontIcon,
  redirects: RedirectsIcon,
  packages: PackagesIcon,
  config: ConfigIcon,
  roles: RolesIcon,
};
