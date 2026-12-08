import type { CsvProblemCode } from '../dataSources/csv/csvTypes';
import type { MessageKey } from '../i18n/messageRef';

const CSV_KEYS = {
  'bytes-over-limit': 'cmsSources.csv.bytesOverLimit',
  'rows-over-limit': 'cmsSources.csv.rowsOverLimit',
  'columns-over-limit': 'cmsSources.csv.columnsOverLimit',
  'cell-over-limit': 'cmsSources.csv.cellOverLimit',
  'header-over-limit': 'cmsSources.csv.headerOverLimit',
  'blank-lines-over-limit': 'cmsSources.csv.blankLinesOverLimit',
  'quote-unclosed': 'cmsSources.csv.quoteUnclosed',
  'encoding-invalid': 'cmsSources.csv.encoding',
  'encoding-utf16': 'cmsSources.csv.encoding',
  'edit-row-missing': 'cmsSources.table.rowGone',
  'edit-column-missing': 'cmsSources.table.fieldGone',
  'edit-cells-count': 'cmsSources.csv.cellsCount',
  'edit-column-name-empty': 'cmsSources.csv.columnNameEmpty',
  'edit-column-name-taken': 'cmsSources.csv.columnNameTaken',
  'edit-last-column': 'cmsSources.csv.lastColumn',
  'edit-no-header': 'cmsSources.csv.noHeader',
  'edits-over-limit': 'cmsSources.csv.editsOverLimit',
  'id-column-missing': 'cmsSources.csv.idColumnMissing',
  'id-empty': 'cmsSources.csv.idEmpty',
  'id-duplicate': 'cmsSources.csv.idDuplicate',
} as const satisfies Record<CsvProblemCode, MessageKey>;

export function csvProblemKey(code: CsvProblemCode): MessageKey {
  return CSV_KEYS[code];
}
