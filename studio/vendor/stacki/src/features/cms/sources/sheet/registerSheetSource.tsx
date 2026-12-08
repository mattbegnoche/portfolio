import { parseSheetLink } from '../../../../../shared/properties/cmsSources/sheet/sheetLink';
import { openSheetInBrowser } from '../../../../ipc/sheetSource';
import { labelize } from '../../cmsSchema';
import { RemoveSourceDialog } from '../RemoveSourceDialog';
import type { WebSourceActions, WebSourceRemoveDialog } from '../web/WebSourceMenu';
import { registerWebSource } from '../web/registerWebSource';
import { ReplaceLinkDialog } from './ReplaceLinkDialog';
import { SheetSourceStep } from './SheetSourceStep';

const RemoveSheet: WebSourceRemoveDialog = (props) => (
  <RemoveSourceDialog
    projectPath={props.projectPath}
    collection={props.collection}
    label={labelize(props.collection)}
    onRemoved={props.onClose}
    onClose={props.onClose}
  />
);

export const SHEET_ACTIONS: WebSourceActions = {
  kind: 'sheet-link',
  open: (url) => {
    const link = parseSheetLink(url);
    if (!link.ok) {
      return undefined;
    }
    return { label: link.value.kind === 'csv-link' ? 'cmsSources.web.openLink' : 'cmsSheet.menu.openGoogle', url: link.value.openUrl };
  },
  openInBrowser: openSheetInBrowser,
  change: { label: 'cmsSheet.menu.replace', Dialog: ReplaceLinkDialog },
  Remove: RemoveSheet,
};

export function registerSheetSource(): void {
  registerWebSource(SheetSourceStep, SHEET_ACTIONS);
}
