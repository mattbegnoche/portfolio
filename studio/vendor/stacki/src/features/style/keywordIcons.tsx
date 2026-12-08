import type { ComponentType, ReactNode } from 'react';
import { assert } from '../../../shared/core/assert';
import type { MessageKey, Translator } from '../../lib/i18n/localeContext';
import type { IconProps } from '../../ui/IconBase';
import { centralIcon } from '../../ui/central/CentralIcon';
import {
  arrowsShow,
  block,
  close,
  columnsThreeWide,
  crop,
  cursorClick,
  downsize,
  eyeOff,
  gridBox,
  kanbanView,
  layoutGridTwo,
  minimize,
  mouseScrollDown,
  placeholder,
  sectionRows,
  spacer,
  square,
  squarePlaceholder,
} from '../../ui/central/centralGeometry';


type Glyph = ComponentType<IconProps & { readonly title?: string }>;

interface KeywordIcon {
  readonly glyph: Glyph;
  readonly nameKey: MessageKey;
}

const BlockGlyph = centralIcon(sectionRows);
const FlexGlyph = centralIcon(kanbanView);
const GridGlyph = centralIcon(gridBox);
const InlineGlyph = centralIcon(spacer);
const InlineBlockGlyph = centralIcon(square);
const InlineFlexGlyph = centralIcon(columnsThreeWide);
const InlineGridGlyph = centralIcon(layoutGridTwo);
const HiddenGlyph = centralIcon(eyeOff);
const ContentsGlyph = centralIcon(placeholder);
const ClickableGlyph = centralIcon(cursorClick);
const PassThroughGlyph = centralIcon(block);
const StretchGlyph = centralIcon(arrowsShow);
const FitInsideGlyph = centralIcon(minimize);
const CoverGlyph = centralIcon(crop);
const OriginalSizeGlyph = centralIcon(squarePlaceholder);
const ShrinkGlyph = centralIcon(downsize);
const ScrollWhenNeededGlyph = centralIcon(mouseScrollDown);
const NoOutlineGlyph = centralIcon(close);

export const DISPLAY_ICONS = {
  block: { glyph: BlockGlyph, nameKey: 'style.keywordIcons.displayBlock' },
  flex: { glyph: FlexGlyph, nameKey: 'style.keywordIcons.displayFlex' },
  grid: { glyph: GridGlyph, nameKey: 'style.keywordIcons.displayGrid' },
  'inline-block': { glyph: InlineBlockGlyph, nameKey: 'style.keywordIcons.displayInlineBlock' },
  'inline-flex': { glyph: InlineFlexGlyph, nameKey: 'style.keywordIcons.displayInlineFlex' },
  'inline-grid': { glyph: InlineGridGlyph, nameKey: 'style.keywordIcons.displayInlineGrid' },
  inline: { glyph: InlineGlyph, nameKey: 'style.keywordIcons.displayInline' },
  none: { glyph: HiddenGlyph, nameKey: 'style.keywordIcons.displayNone' },
  contents: { glyph: ContentsGlyph, nameKey: 'style.keywordIcons.displayContents' },
} as const satisfies Record<string, KeywordIcon>;

export const POINTER_EVENTS_ICONS = {
  auto: { glyph: ClickableGlyph, nameKey: 'style.keywordIcons.pointerEventsAuto' },
  none: { glyph: PassThroughGlyph, nameKey: 'style.keywordIcons.pointerEventsNone' },
} as const satisfies Record<string, KeywordIcon>;

export const OBJECT_FIT_ICONS = {
  fill: { glyph: StretchGlyph, nameKey: 'style.keywordIcons.objectFitFill' },
  contain: { glyph: FitInsideGlyph, nameKey: 'style.keywordIcons.objectFitContain' },
  cover: { glyph: CoverGlyph, nameKey: 'style.keywordIcons.objectFitCover' },
  none: { glyph: OriginalSizeGlyph, nameKey: 'style.keywordIcons.objectFitNone' },
  'scale-down': { glyph: ShrinkGlyph, nameKey: 'style.keywordIcons.objectFitScaleDown' },
} as const satisfies Record<string, KeywordIcon>;

export const OVERFLOW_ICONS = {
  auto: { glyph: ScrollWhenNeededGlyph, nameKey: 'style.keywordIcons.overflowAuto' },
} as const satisfies Record<string, KeywordIcon>;

export const OUTLINE_STYLE_ICONS = {
  none: { glyph: NoOutlineGlyph, nameKey: 'style.keywordIcons.outlineStyleNone' },
} as const satisfies Record<string, KeywordIcon>;

export const KEYWORD_ICONS: Readonly<Record<string, Readonly<Record<string, KeywordIcon>>>> = {
  display: DISPLAY_ICONS,
  'pointer-events': POINTER_EVENTS_ICONS,
  'object-fit': OBJECT_FIT_ICONS,
  overflow: OVERFLOW_ICONS,
  'overflow-x': OVERFLOW_ICONS,
  'overflow-y': OVERFLOW_ICONS,
  'outline-style': OUTLINE_STYLE_ICONS,
};

function iconOf(property: string, value: string): KeywordIcon | undefined {
  const table = KEYWORD_ICONS[property];
  if (table === undefined) {
    return undefined;
  }
  const lower = value.trim().toLowerCase();
  return Object.hasOwn(table, lower) ? table[lower] : undefined;
}

export function keywordIcon(property: string, value: string): ReactNode {
  const icon = iconOf(property, value);
  if (icon === undefined) {
    return undefined;
  }
  const Glyph = icon.glyph;
  return <Glyph />;
}

export function keywordValueName(property: string, value: string, translate: Translator): string | undefined {
  const icon = iconOf(property, value);
  if (icon === undefined) {
    return undefined;
  }
  const name = translate(icon.nameKey);
  assert(name.length > 0, 'keywordValueName: a value has a name');
  return name;
}
