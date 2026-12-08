
import type { ComponentType } from 'react';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { assert } from '../../../shared/core/assert';
import type { IconProps } from '../IconBase';
import {
  BracesIcon,
  CalendarIcon,
  CmsIcon,
  CodeIcon,
  ElementComponentIcon,
  ElementImageIcon,
  ElementLinkIcon,
  FieldNumberIcon,
  FieldSwitchIcon,
  ValueFunctionIcon,
  ValueListIcon,
  ValueTextIcon,
  ValueUnknownIcon,
} from '../Icons';
import { CHIP_PICTURE_ATTRIBUTE, CHIP_PICTURE_PROPERTY } from './chipPictureNames';
import { CHIP_KINDS, type ChipKind } from './chipKindTypes';

export type ChipIconComponent = ComponentType<IconProps>;

export const CHIP_KIND_ICONS: Readonly<Record<ChipKind, ChipIconComponent>> = {
  image: ElementImageIcon,
  component: ElementComponentIcon,
  text: ValueTextIcon,
  markup: CodeIcon,
  link: ElementLinkIcon,
  number: FieldNumberIcon,
  boolean: FieldSwitchIcon,
  list: ValueListIcon,
  object: BracesIcon,
  entry: CmsIcon,
  date: CalendarIcon,
  function: ValueFunctionIcon,
  expression: CodeIcon,
  empty: ValueUnknownIcon,
  unknown: ValueUnknownIcon,
};

export const CHIP_ICON_PX = 12;

export const CHIP_KIND_ATTRIBUTE = 'data-value-kind';
export const CHIP_KIND_LABEL_ATTRIBUTE = 'data-value-kind-label';

export function chipIconMarkup(kind: ChipKind): string {
  const markup = renderToStaticMarkup(createElement(CHIP_KIND_ICONS[kind], { size: CHIP_ICON_PX }));
  assert(markup.startsWith('<svg'), 'chipIconMarkup: an icon draws an svg');
  return markup;
}

function maskURL(markup: string): string {
  const withNamespace = markup.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
  return `url("data:image/svg+xml,${encodeURIComponent(withNamespace)}")`;
}

export function chipIconStyleSheet(): string {
  const rules = [
    `.expr-chip { --chip-kind-icon: ${maskURL(chipIconMarkup('unknown'))}; }`,
    `.expr-chip::before {
  content: '' / attr(${CHIP_KIND_LABEL_ATTRIBUTE});
  display: inline-block;
  width: ${CHIP_ICON_PX}px;
  height: ${CHIP_ICON_PX}px;
  margin-inline-end: 3px;
  vertical-align: -2px;
  background-color: currentColor;
  -webkit-mask: var(--chip-kind-icon) center / ${CHIP_ICON_PX}px ${CHIP_ICON_PX}px no-repeat;
  mask: var(--chip-kind-icon) center / ${CHIP_ICON_PX}px ${CHIP_ICON_PX}px no-repeat;
  pointer-events: none;
  user-select: none;
}`,
  ];
  rules.push(`.expr-chip[${CHIP_PICTURE_ATTRIBUTE}]::before {
  background: var(${CHIP_PICTURE_PROPERTY}) center / cover no-repeat;
  -webkit-mask: none;
  mask: none;
  border-radius: 3px;
}`);
  for (const kind of CHIP_KINDS) {
    rules.push(`.expr-chip[${CHIP_KIND_ATTRIBUTE}="${kind}"] { --chip-kind-icon: ${maskURL(chipIconMarkup(kind))}; }`);
  }
  assert(rules.length === CHIP_KINDS.length + 3, 'chipIconStyleSheet: one rule per kind');
  return rules.join('\n');
}

const STYLE_ID = 'stacki-chip-kind-icons';

export function installChipIconStyles(document: Document): void {
  if (document.getElementById(STYLE_ID) !== null) {
    return;
  }
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = chipIconStyleSheet();
  document.head.append(style);
  assert(document.getElementById(STYLE_ID) === style, 'installChipIconStyles: the sheet is in the document');
}
