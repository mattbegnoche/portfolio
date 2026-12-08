import type { ReactNode } from 'react';
import type { Result } from '../../../../shared/core/result';
import type { RefreshTarget } from '../sources/sourceRefresh';
import type { CellValue, ValueKind } from './view/viewValues';

export type TableAccess =
  | { readonly kind: 'edit' }
  | {
      readonly kind: 'read';
      readonly reason: string;
      readonly errored: boolean;
      readonly refresh: RefreshTarget;
      readonly items?: 'view' | undefined;
    };

export type CellEdit = 'text' | 'number' | 'longtext' | 'choice' | 'toggle' | 'sheet' | 'locked';

export interface ChoiceOption {
  readonly value: string;
  readonly label: string;
}

export interface TableColumn {
  readonly key: string;
  readonly label: string;
  readonly icon: ReactNode;
  readonly required: boolean;
  readonly unique: boolean;
  readonly widthPx: number;
  readonly align: 'start' | 'end';
  readonly kind: ValueKind;
  readonly options: readonly ChoiceOption[];
}

export interface TableRow {
  readonly key: string;
  readonly index: number;
  readonly title: string;
}

export interface CellState {
  readonly edit: CellEdit;
  readonly text: string | undefined;
  readonly pasteable: boolean;
  readonly loading: boolean;
}

export interface CellChange {
  readonly row: number;
  readonly column: string;
  readonly value: unknown;
}

export type ParsedCell = Result<unknown, string>;

export interface ColumnEdits {
  readonly insert: (beside: string, side: 'left' | 'right') => void;
  readonly rename: (key: string) => void;
  readonly remove: (key: string) => void;
  readonly move: (key: string, direction: 'left' | 'right') => void;
  readonly fixed: ReadonlySet<string>;
}

export interface TableAdapter {
  readonly projectPath: string;
  readonly access: TableAccess;
  readonly viewKey: string;
  readonly rows: readonly TableRow[];
  readonly columns: readonly TableColumn[];
  readonly titleColumn: string | undefined;
  readonly cell: (row: number, column: TableColumn) => CellState;
  readonly renderPreview: (row: number, column: TableColumn) => ReactNode;
  readonly valueOf: (row: number, column: TableColumn) => CellValue | undefined;
  readonly choices: (row: number, column: TableColumn) => readonly ChoiceOption[];
  readonly inlineText: (row: number, column: TableColumn) => string;
  readonly toggled: (row: number, column: TableColumn) => unknown;
  readonly parse: (row: number, column: TableColumn, text: string) => ParsedCell;
  readonly apply: (changes: readonly CellChange[]) => void;
  readonly editValue: (row: number, column: TableColumn) => unknown;
  readonly renderEditor: (row: number, column: TableColumn, value: unknown, onChange: (value: unknown) => void) => ReactNode;
  readonly checkValue: (row: number, column: TableColumn, value: unknown) => Result<unknown, string>;
  readonly commitEdit: (row: number, column: TableColumn, value: unknown) => void;
  readonly bulkColumns: readonly TableColumn[];
  readonly renderBulkEditor: (column: TableColumn, value: unknown, onChange: (value: unknown) => void) => ReactNode;
  readonly checkBulk: (column: TableColumn, value: unknown) => Result<unknown, string>;
  readonly openItem: (row: number) => void;
  readonly addItem: (() => void) | undefined;
  readonly onVisibleRows: ((rows: readonly number[]) => void) | undefined;
  readonly onValuesWanted: ((wanted: boolean) => void) | undefined;
  readonly readCount: { readonly read: number; readonly total: number } | undefined;
  readonly columnEdits?: ColumnEdits | undefined;
}
