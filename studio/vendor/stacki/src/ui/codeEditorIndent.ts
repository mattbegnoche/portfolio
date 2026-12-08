
import { indentLess, indentMore, insertTab } from '@codemirror/commands';
import { indentUnit } from '@codemirror/language';
import { EditorState, Prec, type Extension } from '@codemirror/state';
import { keymap } from '@codemirror/view';
import { CODE_INDENT_UNIT } from '../../shared/core/indent';
import { currentCodeTabWidth } from './codeFormat/codeTabWidth';
import type { CodeIndentStyle } from './codeIndentStyle';

export { codeIndentStyleFor, type CodeIndentStyle } from './codeIndentStyle';

export function codeIndentSettings(style: CodeIndentStyle = 'tabs'): readonly Extension[] {
  const width = currentCodeTabWidth();
  return [EditorState.tabSize.of(width), indentUnit.of(style === 'spaces' ? ' '.repeat(width) : CODE_INDENT_UNIT)];
}

export function codeIndentExtensions(style: CodeIndentStyle = 'tabs'): readonly Extension[] {
  const tabKey = style === 'spaces' ? { key: 'Tab', run: indentMore, shift: indentLess } : { key: 'Tab', run: insertTab, shift: indentLess };
  return [...codeIndentSettings(style), Prec.high(keymap.of([tabKey]))];
}
