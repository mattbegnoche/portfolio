
import type { Attr } from '../../../shared/page/pageNode';
import { assert } from '../../../shared/core/assert';
import { LIMITS } from '../../../shared/core/limits';
import type { Translator } from '../../../shared/properties/i18n/messageRef';
import type { FieldDefinition } from './propRules';
import { optionAttr } from './propKinds';

export interface BoundValueChoice {
  readonly label: string;
  readonly value: Attr;
}

export function boundValueChoices(field: FieldDefinition | undefined, translate: Translator): readonly BoundValueChoice[] | undefined {
  if (field === undefined) {
    return undefined;
  }
  if (field.type === 'boolean') {
    return [
      { label: translate('props.newProp.form.true'), value: { type: 'expr', value: 'true' } },
      { label: translate('props.newProp.form.false'), value: { type: 'expr', value: 'false' } },
    ];
  }
  const options = field.type === 'enum' ? (field.options ?? []) : [];
  if (options.length === 0) {
    return undefined;
  }
  assert(options.length <= LIMITS.propOptionsMax, 'boundValueChoices: options are bounded');
  const choices = options.filter((option) => option !== '').map((option) => ({ label: option, value: optionAttr(field, option) }));
  assert(choices.length <= options.length, 'boundValueChoices: one choice per option');
  return choices;
}

export function withForwardedNote(tooltip: string, forwardedFrom: string | undefined, translate: Translator): string {
  if (forwardedFrom === undefined) {
    return tooltip;
  }
  const note = translate('props.field.optionsFrom', { component: forwardedFrom });
  return tooltip === '' ? note : `${tooltip}\n${note}`;
}
