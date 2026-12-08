import { assert } from '../../shared/core/assert';
import type { RichFeature } from './richTextFormat';

export const RICH_TOOLS = [
  'bold',
  'italic',
  'link',
  'image',
  'table',
  'undo',
  'redo',
  'bulletList',
  'numberList',
  'taskList',
  'underline',
  'strike',
  'quote',
  'code',
  'superscript',
  'subscript',
  'footnote',
  'rule',
  'codeBlock',
  'htmlBlock',
  'component',
  'clear',
] as const;
export type RichTool = (typeof RICH_TOOLS)[number];

export const RICH_TOOL_SECTIONS: readonly (readonly RichTool[])[] = [
  ['bold', 'italic', 'underline', 'strike', 'code', 'superscript', 'subscript'],
  ['link', 'image', 'table', 'footnote'],
  ['bulletList', 'numberList', 'taskList', 'quote', 'rule', 'codeBlock', 'htmlBlock', 'component'],
  ['clear'],
  ['undo', 'redo'],
];

export const GFM_TOOLS: ReadonlySet<RichTool> = new Set(['table', 'taskList', 'footnote']);

const HTML_TOOLS: ReadonlySet<RichTool> = new Set(['underline', 'superscript', 'subscript', 'htmlBlock']);

export function richToolsFor(options: {
  readonly image: boolean;
  readonly history: boolean;
  readonly features?: ReadonlySet<RichFeature> | undefined;
  readonly gfm?: boolean;
}): readonly RichTool[] {
  const { features } = options;
  const tools = RICH_TOOLS.filter((tool) => {
    if (tool === 'image') {
      return options.image;
    }
    if (GFM_TOOLS.has(tool)) {
      return options.gfm === true;
    }
    if (tool === 'undo' || tool === 'redo') {
      return options.history;
    }
    if (tool === 'codeBlock') {
      return features?.has('codeBlock') === true;
    }
    if (tool === 'component') {
      return features?.has('component') === true;
    }
    if (features !== undefined && HTML_TOOLS.has(tool)) {
      return features.has('html');
    }
    return tool !== 'htmlBlock';
  });
  assert(tools.length > 0, 'richToolsFor: the toolbar has tools');
  assert(tools.length <= RICH_TOOLS.length, 'richToolsFor: no tool is offered twice');
  return tools;
}

export interface FitInput {
  readonly toolCount: number;
  readonly toolPx: number;
  readonly gapPx: number;
  readonly roomPx: number;
}

export function fitCount(input: FitInput): number {
  assert(Number.isSafeInteger(input.toolCount), 'fitCount: a whole number of tools');
  assert(input.toolCount >= 0, 'fitCount: no negative tool count');
  assert(input.toolCount <= RICH_TOOLS.length, 'fitCount: at most every tool');
  assert(input.toolPx > 0, 'fitCount: a tool has a width');
  assert(input.gapPx >= 0, 'fitCount: no negative gap');
  const stepPx = input.toolPx + input.gapPx;
  const roomPx = input.roomPx + 0.5;
  if (input.toolCount * stepPx <= roomPx) {
    return input.toolCount;
  }
  const beside = Math.floor((roomPx - stepPx) / stepPx);
  const count = Math.min(Math.max(beside, 0), input.toolCount - 1);
  assert(count < input.toolCount, 'fitCount: a row that overflows hides at least one tool');
  assert(count * stepPx + stepPx <= Math.max(roomPx, stepPx), 'fitCount: the kept tools and the More button fit');
  return count;
}

export interface ToolSplit {
  readonly inline: readonly RichTool[];
  readonly sections: readonly (readonly RichTool[])[];
}

export function splitTools(tools: readonly RichTool[], count: number): ToolSplit {
  assert(Number.isSafeInteger(count), 'splitTools: a whole number kept');
  assert(count >= 0, 'splitTools: no negative count');
  assert(count <= tools.length, 'splitTools: no more kept than there are');
  const inline = tools.slice(0, count);
  const hidden = new Set(tools.slice(count));
  const sections = RICH_TOOL_SECTIONS.map((section) => section.filter((tool) => hidden.has(tool))).filter((section) => section.length > 0);
  const shown = sections.reduce((total, section) => total + section.length, 0);
  assert(shown === hidden.size, 'splitTools: every hidden tool is in the More menu');
  assert(inline.length + shown === tools.length, 'splitTools: every tool is on the row or in the menu');
  return { inline, sections };
}
