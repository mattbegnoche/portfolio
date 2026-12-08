
import { assert } from '../../../../shared/core/assert';
import type { Translator } from '../../../lib/i18n/localeContext';
import { canOpenFrontmatterVariable } from '../frontmatterVariable';
import { isOpenable, type DataHomeHost } from './dataHomeHost';
import { dataEditOffer } from './dataHomeOffer';
import type { DataEditRowProps } from './DataEditRow';
import type { DataHomeState } from './useDataHome';

export interface DataEditRowInput {
  readonly name: string;
  readonly state: DataHomeState;
  readonly host: DataHomeHost | undefined;
  readonly codeTarget: 'local' | 'file' | undefined;
  readonly codeFile: string | undefined;
  readonly onCode: () => void;
  readonly onClose: () => void;
}

export function dataEditRow(input: DataEditRowInput, translate: Translator): DataEditRowProps | undefined {
  const { name, state, host, codeTarget } = input;
  if (name === '') {
    return undefined;
  }
  const home = state.kind === 'resolved' ? state.home : undefined;
  if (home !== undefined && host !== undefined && isOpenable(home)) {
    if (home.kind !== 'frontmatter-variable' || canOpenFrontmatterVariable()) {
      return {
        offer: dataEditOffer(home, name, translate),
        onEdit: () => {
          input.onClose();
          host.open(home, name);
        },
        showCode: codeTarget === undefined ? undefined : { label: translate('props.dataHome.showCode', { name }), onShow: input.onCode },
      };
    }
  }
  if (codeTarget === undefined) {
    return undefined;
  }
  assert(codeTarget === 'local' || codeTarget === 'file', 'dataEditRow: the code is here or in an imported file');
  if (state.kind === 'pending') {
    return {
      offer: { label: translate('props.dataHome.edit.pending', { name }), tooltip: undefined, icon: 'code' },
      onEdit: input.onCode,
      showCode: undefined,
    };
  }
  const file = input.codeFile;
  const offer =
    file === undefined
      ? { label: translate('props.dataHome.edit.code'), tooltip: undefined, icon: 'code' as const }
      : dataEditOffer({ kind: 'code-only', file, reason: 'dynamic' }, name, translate);
  return { offer, onEdit: input.onCode, showCode: undefined };
}
