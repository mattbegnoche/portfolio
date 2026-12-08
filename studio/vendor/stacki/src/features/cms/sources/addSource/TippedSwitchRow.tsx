import type { SwitchProps } from '../../../../ui/Switch';
import { Switch } from '../../../../ui/Switch';
import TipAnchor from '../../../../ui/TipAnchor';
import { assert } from '../../../../../shared/core/assert';

export function TippedSwitchRow(props: SwitchProps & { readonly tip: string }) {
  assert(props.label.length > 0, 'A switch row shows its label');
  assert(props.tip.length > 0, 'A switch row’s tooltip says something');
  return (
    <label className="ui-switch-row source-switch-row">
      <TipAnchor text={props.tip}>
        <span className="ui-switch-row-label">{props.label}</span>
      </TipAnchor>
      <Switch label={props.label} checked={props.checked} disabled={props.disabled ?? false} onToggle={props.onToggle} />
    </label>
  );
}
