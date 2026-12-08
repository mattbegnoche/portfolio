import { useState, type ReactNode } from 'react';
import type { RemoteDocumentList } from '../../../../../shared/properties/cmsRemote';
import type { CellInput, CsvGesture } from '../../../../../shared/properties/cmsSources/csvSourceContract';
import type { CsvFieldType } from '../../../../../shared/properties/cmsSources/csvFields';
import { looksLikeCsvFormula } from '../../../../../shared/properties/dataSources/csv/csvFormulaCells';
import type { MessageKey } from '../../../../../shared/properties/i18n/messageRef';
import { editSourceTable } from '../../../../ipc/remoteSource';
import { useTranslate, useTranslateDescribed } from '../../../../lib/i18n/useTranslate';
import { confirmDialog } from '../../../../ui/ConfirmDialog';
import { reportErrorToast } from '../../../../ui/errorNotices';
import type { ColumnEdits } from '../../table/tableTypes';
import { recordSourceStep, useSourceUndo } from '../sourceUndo';
import { ColumnNameDialog, type ColumnNaming } from './ColumnNameDialog';

export interface CsvTableEdits {
  readonly active: boolean;
  readonly cells: (cells: readonly { readonly row: string; readonly field: string; readonly value: unknown }[]) => Promise<boolean>;
  readonly addRow: () => Promise<boolean>;
  readonly removeRows: (rows: readonly string[]) => Promise<boolean>;
  readonly moveRow: (row: string, before: string | undefined) => Promise<boolean>;
  readonly columnEdits: ColumnEdits | undefined;
  readonly dialog: ReactNode;
}

type Naming = { readonly naming: ColumnNaming; readonly gesture: (name: string, type: CsvFieldType) => CsvGesture };

export function useCsvTableEdits(input: {
  readonly projectPath: string;
  readonly collection: string;
  readonly list: RemoteDocumentList;
  readonly labelOf: (field: string) => string;
  readonly onChanged: () => void;
}): CsvTableEdits {
  const translate = useTranslate();
  const translateDescribed = useTranslateDescribed();
  const record = useSourceUndo();
  const [naming, setNaming] = useState<Naming | undefined>(undefined);
  const source = input.list.source;
  const active = source?.kind === 'csv-file' && source.access.kind === 'edit';
  const run = async (gesture: CsvGesture, label: MessageKey): Promise<boolean> => {
    const result = await editSourceTable(input.projectPath, input.collection, gesture);
    input.onChanged();
    if (!result.ok) {
      reportErrorToast(translateDescribed(result));
      return false;
    }
    recordSourceStep(record, { projectPath: input.projectPath, token: result.value.undo, label, translate, translateDescribed, after: input.onChanged });
    return true;
  };
  const columnEdits: ColumnEdits | undefined = active
    ? {
        insert: (beside, side) =>
          setNaming({ naming: { kind: 'new' }, gesture: (name, type) => ({ kind: 'add-column', name, type, beside: { field: beside, side } }) }),
        rename: (field) => setNaming({ naming: { kind: 'rename', name: input.labelOf(field) }, gesture: (name) => ({ kind: 'rename-column', field, name }) }),
        remove: (field) => void removeColumn(field),
        move: (field, direction) => void run({ kind: 'move-column', field, direction }, 'cmsSources.undo.columns'),
        fixed: new Set(source?.addressField === undefined ? [] : [source.addressField]),
      }
    : undefined;
  const removeColumn = async (field: string) => {
    const confirmed = await confirmDialog({
      title: translate('cmsSources.column.deleteTitle', { column: input.labelOf(field) }),
      body: translate('cmsSources.column.deleteBody', { file: input.collection }),
      confirmLabel: translate('cmsSources.column.delete'),
      danger: true,
    });
    if (confirmed) {
      await run({ kind: 'remove-column', field }, 'cmsSources.undo.columns');
    }
  };
  return {
    active,
    cells: (cells) =>
      run({ kind: 'cells', cells: cells.map((cell) => ({ row: cell.row, field: cell.field, value: cellInput(cell.value) })) }, 'cmsSources.undo.table'),
    addRow: () => run({ kind: 'add-row', values: [] }, 'cmsSources.undo.table'),
    removeRows: (rows) => run({ kind: 'remove-rows', rows }, 'cmsSources.undo.table'),
    moveRow: (row, before) => run({ kind: 'move-row', row, before }, 'cmsSources.undo.table'),
    columnEdits,
    dialog:
      naming === undefined ? undefined : (
        <ColumnNameDialog
          naming={naming.naming}
          onSave={(name, type) => run(naming.gesture(name, type), 'cmsSources.undo.columns')}
          onClose={() => setNaming(undefined)}
        />
      ),
  };
}

export function formulaLike(value: unknown): boolean {
  return typeof value === 'string' && looksLikeCsvFormula(value);
}

function cellInput(value: unknown): CellInput {
  if (value === undefined || value === null) {
    return undefined;
  }
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  return String(value);
}
