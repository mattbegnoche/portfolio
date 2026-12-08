import { assert } from '../../shared/core/assert';
import { shortcutAction, type RichTextAction } from './richTextCommands';

export type InlineTool = 'bold' | 'italic' | 'link' | 'underline' | 'strike' | 'code' | 'superscript' | 'subscript' | 'clear';

export interface InlineKeyPress {
  readonly key: string;
  readonly code: string;
  readonly mod: boolean;
  readonly shift: boolean;
  readonly alt: boolean;
}

export type InlineKeyAction = 'break' | 'ignore' | 'browser' | InlineTool;

export function toolAction(tool: InlineTool): Exclude<RichTextAction, { readonly kind: 'block' | 'list' | 'rule' | 'htmlBlock' | 'history' }> {
  switch (tool) {
    case 'link':
      return { kind: 'link' };
    case 'clear':
      return { kind: 'clear' };
    case 'bold':
    case 'italic':
    case 'underline':
    case 'strike':
    case 'code':
    case 'superscript':
    case 'subscript':
      return { kind: 'mark', mark: tool };
    default: {
      const exhaustive: never = tool;
      return exhaustive;
    }
  }
}

export function inlineKeyAction(press: InlineKeyPress): InlineKeyAction {
  assert(press.key.length > 0, 'inlineKeyAction: a key press names its key');
  if (press.key === 'Enter') {
    return press.shift && !press.mod && !press.alt ? 'break' : 'ignore';
  }
  const action = shortcutAction(press);
  if (action === undefined) {
    return 'browser';
  }
  switch (action.kind) {
    case 'mark':
      return action.mark;
    case 'link':
      return 'link';
    case 'clear':
      return 'clear';
    case 'history':
      return 'browser';
    case 'block':
    case 'list':
    case 'rule':
    case 'htmlBlock':
      return 'ignore';
    default: {
      const exhaustive: never = action;
      return exhaustive;
    }
  }
}
