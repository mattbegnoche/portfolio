import { CheckIcon } from '../../../ui/Icons';

export function TableCheck(props: {
  readonly label: string;
  readonly state: 'on' | 'off' | 'mixed';
  readonly focusable: boolean;
  readonly onChange: () => void;
}) {
  return (
    <label className={`cms-table-check is-${props.state}`}>
      <input
        type="checkbox"
        className="cms-table-check-input"
        aria-label={props.label}
        tabIndex={props.focusable ? 0 : -1}
        checked={props.state === 'on'}
        ref={(element) => {
          if (element !== null) {
            element.indeterminate = props.state === 'mixed';
          }
        }}
        onChange={props.onChange}
      />
      <span className="cms-table-check-box" aria-hidden="true">
        {props.state === 'on' && <CheckIcon size={10} />}
        {props.state === 'mixed' && <span className="cms-table-check-dash" />}
      </span>
    </label>
  );
}
