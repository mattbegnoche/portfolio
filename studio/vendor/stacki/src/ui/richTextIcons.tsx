import { centralIcon } from './central/CentralIcon';
import {
  asterisk as centralAsterisk,
  checkCircle as centralCheckCircle,
  table as centralTable,
  bold as centralBold,
  bulletList as centralBulletList,
  clearFormat as centralClearFormat,
  code as centralCode,
  codeBrackets as centralCodeBrackets,
  componentAdd as centralComponentAdd,
  copy as centralCopy,
  terminal as centralTerminal,
  divider as centralDivider,
  image as centralImage,
  italic as centralItalic,
  link as centralLink,
  numberList as centralNumberList,
  quote as centralQuote,
  redo as centralRedo,
  strike as centralStrike,
  subscript as centralSubscript,
  superscript as centralSuperscript,
  underline as centralUnderline,
  undo as centralUndo,
  unlink as centralUnlink,
} from './central/centralGeometry';

export const BoldIcon = centralIcon(centralBold);

export const TableToolIcon = centralIcon(centralTable);

export const TaskListIcon = centralIcon(centralCheckCircle);

export const FootnoteIcon = centralIcon(centralAsterisk);

export const ItalicIcon = centralIcon(centralItalic);

export const UnderlineIcon = centralIcon(centralUnderline);

export const StrikeIcon = centralIcon(centralStrike);

export const SuperscriptIcon = centralIcon(centralSuperscript);

export const SubscriptIcon = centralIcon(centralSubscript);

export const InlineCodeIcon = centralIcon(centralCode);

export const LinkIcon = centralIcon(centralLink);

export const UnlinkIcon = centralIcon(centralUnlink);

export const BulletListIcon = centralIcon(centralBulletList);

export const NumberListIcon = centralIcon(centralNumberList);

export const QuoteIcon = centralIcon(centralQuote);

export const RuleIcon = centralIcon(centralDivider);

export const ClearFormatIcon = centralIcon(centralClearFormat);

export const ImageToolIcon = centralIcon(centralImage);

export const UndoIcon = centralIcon(centralUndo);

export const RedoIcon = centralIcon(centralRedo);

export const CodeBlockIcon = centralIcon(centralTerminal);

export const HtmlBlockIcon = centralIcon(centralCodeBrackets);

export const ComponentToolIcon = centralIcon(centralComponentAdd);

export const CopyLinkIcon = centralIcon(centralCopy);
