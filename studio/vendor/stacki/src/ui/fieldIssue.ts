import { createContext } from 'react';
import { assert } from '../../shared/core/assert';

export interface FieldIssue {
  readonly message: string;
}

export interface FieldMarks {
  readonly required: boolean;
  readonly issue: FieldIssue | undefined;
}

export const NO_FIELD_MARKS: FieldMarks = { required: false, issue: undefined };

export const FieldMarksContext = createContext<FieldMarks>(NO_FIELD_MARKS);

export type RequiredReveal = 'now' | 'touched' | 'withheld';
export const RequiredRevealContext = createContext<RequiredReveal>('now');

const FIELD_CONTROLS =
  'input:not([type="hidden"]), textarea, select, [contenteditable="true"], [role="textbox"], [role="combobox"], [role="listbox"], [role="spinbutton"]';
const DESCRIBED_ONLY = 'button.dd-trigger';
const OWNED = 'data-field-issue-aria';
const FIELD_CONTROLS_MAX = 64;

export function markFieldControls(field: Element, marks: FieldMarks, descriptionId: string): () => void {
  assert(descriptionId.length > 0, 'markFieldControls: a description id');
  const controls = ownControls(field, `${FIELD_CONTROLS}, ${DESCRIBED_ONLY}`);
  assert(controls.length <= FIELD_CONTROLS_MAX, 'markFieldControls: a field has a bounded number of controls');
  for (const control of controls) {
    control.setAttribute(OWNED, '');
    const stated = control.matches(FIELD_CONTROLS);
    if (marks.required && stated) {
      control.setAttribute('aria-required', 'true');
    }
    if (marks.issue === undefined) {
      continue;
    }
    if (stated) {
      control.setAttribute('aria-invalid', 'true');
    }
    control.setAttribute('aria-describedby', withToken(control.getAttribute('aria-describedby') ?? undefined, descriptionId));
  }
  return () => {
    for (const control of controls) {
      if (!control.hasAttribute(OWNED)) {
        continue;
      }
      control.removeAttribute(OWNED);
      control.removeAttribute('aria-required');
      control.removeAttribute('aria-invalid');
      const rest = withoutToken(control.getAttribute('aria-describedby') ?? undefined, descriptionId);
      if (rest === '') {
        control.removeAttribute('aria-describedby');
      } else {
        control.setAttribute('aria-describedby', rest);
      }
    }
  };
}

export function focusFirstFieldIssue(container: Element): boolean {
  const mark = container.querySelector('.field-issue-mark');
  if (mark === null) {
    return false;
  }
  const field = mark.closest('.props-field');
  assert(field !== null, 'focusFirstFieldIssue: a mark sits in a field');
  field.scrollIntoView({ block: 'center', inline: 'nearest' });
  const control = ownControls(field, `${FIELD_CONTROLS}, ${DESCRIBED_ONLY}`).find((candidate) => candidate instanceof HTMLElement);
  if (control instanceof HTMLElement) {
    control.focus({ preventScroll: true });
  }
  return true;
}

function ownControls(field: Element, selector: string): readonly Element[] {
  const all = Array.from(field.querySelectorAll(selector)).slice(0, FIELD_CONTROLS_MAX * 4);
  return all.filter((control) => control.closest('.props-field') === field).slice(0, FIELD_CONTROLS_MAX);
}

function withToken(list: string | undefined, token: string): string {
  const tokens = (list ?? '').split(/\s+/).filter((entry) => entry !== '' && entry !== token);
  return [...tokens, token].join(' ');
}

function withoutToken(list: string | undefined, token: string): string {
  return (list ?? '')
    .split(/\s+/)
    .filter((entry) => entry !== '' && entry !== token)
    .join(' ');
}
