import { useCallback, useEffect, type ReactNode, type RefCallback } from 'react';
import { useCoarsePointer } from './coarsePointer';
import { useTranslate } from '../lib/i18n/useTranslate';
import type { MessageKey, Translator } from '../lib/i18n/localeContext';
import Dropdown from './Dropdown';
import { MoreIcon } from './Icons';
import Menu, { useMenuTrigger, type MenuEntry } from './Menu';
import type { FormatState, RawBlock, RichTextAction } from './richTextCommands';
import type { Block } from './richTextModel';
import type { RichFeature } from './richTextFormat';
import { richToolsFor, splitTools, type RichTool } from './richToolbarModel';
import { MOD, RICH_TOOL_SPECS, richToolLabel, type FieldTool } from './richToolbarTools';
import { useToolbarFit } from './useToolbarFit';

export { MOD } from './richToolbarTools';

interface Props {
  readonly format: FormatState;
  readonly locked: boolean;
  readonly onAction: (action: RichTextAction) => void;
  readonly onImage?: (() => void) | undefined;
  readonly onGfm?: ((tool: Exclude<FieldTool, 'image' | 'component'>, anchor: HTMLElement | undefined) => void) | undefined;
  readonly features?: ReadonlySet<RichFeature> | undefined;
  readonly onComponent?: (() => void) | undefined;
}

const BLOCK_CHOICES: readonly {
  readonly value: Block;
  readonly label: MessageKey;
  readonly level?: number;
  readonly hint: string;
}[] = [
  { value: 'p', label: 'ui.htmlToolbar.paragraph', hint: `${MOD}⌥0` },
  { value: 'h1', label: 'ui.htmlToolbar.heading', level: 1, hint: '#' },
  { value: 'h2', label: 'ui.htmlToolbar.heading', level: 2, hint: '##' },
  { value: 'h3', label: 'ui.htmlToolbar.heading', level: 3, hint: '###' },
  { value: 'h4', label: 'ui.htmlToolbar.heading', level: 4, hint: '####' },
  { value: 'h5', label: 'ui.htmlToolbar.heading', level: 5, hint: '#####' },
  { value: 'h6', label: 'ui.htmlToolbar.heading', level: 6, hint: '######' },
  { value: 'blockquote', label: 'ui.htmlToolbar.quote', hint: '>' },
  { value: 'pre', label: 'ui.htmlToolbar.codeBlock', hint: '```' },
];

export function HtmlToolbar(props: Props) {
  const { format, onAction, onImage, onGfm } = props;
  const translate = useTranslate();
  const touch = useCoarsePointer();
  const tools = richToolsFor({ image: onImage !== undefined, history: touch, features: props.features, gfm: onGfm !== undefined });
  const fit = useToolbarFit(tools.length);
  const split = splitTools(tools, fit.count ?? tools.length);
  const press = (tool: RichTool): void => {
    const action = RICH_TOOL_SPECS[tool].action;
    if (action === 'image') {
      onImage?.();
    } else if (action === 'component') {
      props.onComponent?.();
    } else if (action === 'table' || action === 'taskList' || action === 'footnote') {
      const row = document.activeElement?.closest('.html-field') ?? undefined;
      const anchor = row?.querySelector<HTMLElement>(`[data-tool="${tool}"]`) ?? row?.querySelector<HTMLElement>('.html-tool-more') ?? undefined;
      onGfm?.(action, anchor ?? undefined);
    } else {
      onAction(action);
    }
  };
  const blockOptions = BLOCK_CHOICES.map((choice) => ({
    value: choice.value,
    label: translate(choice.label, { level: choice.level ?? 0 }),
    hint: choice.hint,
  }));
  return (
    <div className="html-toolbar" role="toolbar" aria-label={translate('ui.htmlToolbar.ariaLabel')}>
      <fieldset ref={fit.row} className="html-toolbar-controls" disabled={props.locked}>
        <Dropdown<Block | 'raw'>
          className="html-block-style"
          ariaLabel={translate('ui.htmlToolbar.textStyle')}
          value={format.raw === undefined ? format.block : 'raw'}
          disabled={format.raw !== undefined}
          livePreview={false}
          options={format.raw === undefined ? blockOptions : [...blockOptions, { value: 'raw' as const, label: rawLabel(format.raw, translate), hint: '' }]}
          onChange={(block) => {
            if (block !== 'raw') {
              onAction({ kind: 'block', block });
            }
          }}
        />
        {split.inline.map((tool) => {
          const spec = RICH_TOOL_SPECS[tool];
          return (
            <ToolButton
              key={tool}
              tool={tool}
              label={translate(richToolLabel(tool, format))}
              keys={spec.keys}
              pressed={spec.pressed(format)}
              onPress={() => press(tool)}
            >
              {spec.icon}
            </ToolButton>
          );
        })}
        <MoreTools sections={split.sections} format={format} more={fit.more} onPress={press} />
      </fieldset>
    </div>
  );
}

function rawLabel(raw: RawBlock, translate: Translator): string {
  switch (raw.kind) {
    case 'component':
      return raw.name === '' ? translate('ui.richMdx.componentBlock') : raw.name;
    case 'html':
      return translate('ui.htmlToolbar.htmlBlock');
    case 'imports':
      return translate('ui.richMdx.importLines');
    default: {
      const exhaustive: never = raw;
      return exhaustive;
    }
  }
}

function MoreTools(props: {
  readonly sections: readonly (readonly RichTool[])[];
  readonly format: FormatState;
  readonly more: RefCallback<HTMLButtonElement>;
  readonly onPress: (tool: RichTool) => void;
}) {
  const translate = useTranslate();
  const trigger = useMenuTrigger();
  const idle = props.sections.length === 0;
  const { open, close } = trigger;
  const attachTrigger = trigger.ref;
  const attachMore = props.more;
  const attach = useCallback<RefCallback<HTMLButtonElement>>(
    (element) => {
      attachTrigger(element);
      attachMore(element);
    },
    [attachTrigger, attachMore],
  );
  useEffect(() => {
    if (idle && open) {
      close();
    }
  }, [idle, open, close]);
  const label = translate('ui.htmlToolbar.more');
  const entries: MenuEntry[] = [];
  props.sections.forEach((section, at) => {
    if (at > 0) {
      entries.push({ kind: 'divider', id: `divider-${String(at)}` });
    }
    for (const tool of section) {
      const spec = RICH_TOOL_SPECS[tool];
      const pressed = spec.pressed(props.format);
      entries.push({
        kind: 'item',
        id: tool,
        label: translate(richToolLabel(tool, props.format)),
        icon: spec.icon,
        ...(spec.keys === '' ? {} : { shortcut: spec.keys }),
        ...(pressed === undefined ? {} : { checked: pressed, checkRole: 'checkbox' as const }),
        onSelect: () => props.onPress(tool),
      });
    }
  });
  const anyOn = props.sections.some((section) => section.some((tool) => RICH_TOOL_SPECS[tool].pressed(props.format) === true));
  return (
    <>
      <button
        ref={attach}
        type="button"
        className={`html-tool html-tool-more${idle ? ' is-idle' : ''}${anyOn ? ' has-on' : ''}`}
        data-tooltip={label}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={trigger.open}
        aria-hidden={idle ? true : undefined}
        tabIndex={idle ? -1 : undefined}
        onMouseDown={(event) => event.preventDefault()}
        onClick={trigger.toggle}
      >
        <MoreIcon size={14} />
      </button>
      {!idle && <Menu open={open} anchor={trigger.anchor} entries={entries} label={label} placement="below-end" widthPxMin={200} onClose={close} />}
    </>
  );
}

function ToolButton(props: {
  readonly tool: RichTool;
  readonly label: string;
  readonly keys: string;
  readonly pressed: boolean | undefined;
  readonly children: ReactNode;
  readonly onPress: () => void;
}) {
  return (
    <button
      type="button"
      className="html-tool"
      data-tool={props.tool}
      data-tooltip={props.keys === '' ? props.label : `${props.label}  ${props.keys}`}
      aria-label={props.label}
      aria-pressed={props.pressed}
      onMouseDown={(event) => event.preventDefault()}
      onClick={props.onPress}
    >
      {props.children}
    </button>
  );
}
