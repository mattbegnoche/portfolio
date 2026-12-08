import { openWebPage } from '../web/openWebPage';
import type { WebSourceActions } from '../web/WebSourceMenu';
import { registerWebSource } from '../web/registerWebSource';
import { EditRestDialog } from './EditRestDialog';
import { RemoveRestSourceDialog } from './RemoveRestSourceDialog';
import { restSourcesAvailable } from './restBridge';
import { RestSourceStep } from './RestSourceStep';

export const REST_ACTIONS: WebSourceActions = {
  kind: 'rest-api',
  open: (url) => ({ label: 'cmsSources.web.openLink', url }),
  openInBrowser: openWebPage,
  change: { label: 'cmsRest.menu.edit', Dialog: EditRestDialog },
  Remove: RemoveRestSourceDialog,
  unavailable: () => (restSourcesAvailable() ? undefined : 'cmsSources.web.desktopOnly'),
};

export function registerRestSource(): void {
  registerWebSource(RestSourceStep, REST_ACTIONS);
}
