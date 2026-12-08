
export const CSV_DELIMITERS = ['comma', 'semicolon', 'tab', 'pipe'] as const;
export type CsvDelimiter = (typeof CSV_DELIMITERS)[number];

export const CSV_DELIMITER_CHARACTERS = {
  comma: ',',
  semicolon: ';',
  tab: '\t',
  pipe: '|',
} as const satisfies Record<CsvDelimiter, string>;

export type CsvLineEnding = 'lf' | 'crlf' | 'cr';

export type CsvTerminator = '' | '\n' | '\r\n' | '\r';

export const CSV_LINE_ENDING_TEXT = {
  lf: '\n',
  crlf: '\r\n',
  cr: '\r',
} as const satisfies Record<CsvLineEnding, CsvTerminator>;

export type CsvHeaderMode = 'first-row' | 'none';

export type CsvDelimiterChoice = CsvDelimiter | 'detect';

export interface CsvParseOptions {
  readonly delimiter: CsvDelimiterChoice;
  readonly header: CsvHeaderMode;
}

export interface CsvDialect {
  readonly delimiter: CsvDelimiter;
  readonly lineEnding: CsvLineEnding;
  readonly byteOrderMark: 'utf8' | 'none';
  readonly trailingNewline: 'present' | 'absent';
  readonly quoting: 'minimal' | 'all';
  readonly header: CsvHeaderMode;
}

export interface CsvField {
  readonly value: string;
  readonly raw: string;
  readonly quoted: boolean;
}

export interface CsvRecord {
  readonly fields: readonly CsvField[];
  readonly terminator: CsvTerminator;
  readonly line: number;
}

export interface CsvColumn {
  readonly name: string;
  readonly header: string | undefined;
}

export interface CsvRow {
  readonly cells: readonly string[];
  readonly record: number;
  readonly line: number;
}

export interface CsvPosition {
  readonly line: number;
  readonly field: number;
}

export const CSV_PROBLEM_CODES = [
  'bytes-over-limit',
  'rows-over-limit',
  'columns-over-limit',
  'cell-over-limit',
  'header-over-limit',
  'blank-lines-over-limit',
  'quote-unclosed',
  'encoding-invalid',
  'encoding-utf16',
  'edit-row-missing',
  'edit-column-missing',
  'edit-cells-count',
  'edit-column-name-empty',
  'edit-column-name-taken',
  'edit-last-column',
  'edit-no-header',
  'edits-over-limit',
  'id-column-missing',
  'id-empty',
  'id-duplicate',
] as const;
export type CsvProblemCode = (typeof CSV_PROBLEM_CODES)[number];

export interface CsvProblem {
  readonly code: CsvProblemCode;
  readonly message: string;
  readonly at: CsvPosition | undefined;
}

export const CSV_NOTICE_CODES = ['row-short', 'row-long', 'quote-stray', 'quote-in-field', 'header-renamed', 'line-endings-mixed'] as const;
export type CsvNoticeCode = (typeof CSV_NOTICE_CODES)[number];

export interface CsvNotice {
  readonly code: CsvNoticeCode;
  readonly at: CsvPosition;
}

export interface ParsedTable {
  readonly dialect: CsvDialect;
  readonly columns: readonly CsvColumn[];
  readonly rows: readonly CsvRow[];
  readonly records: readonly CsvRecord[];
  readonly headerRecord: number | undefined;
  readonly notices: readonly CsvNotice[];
}
