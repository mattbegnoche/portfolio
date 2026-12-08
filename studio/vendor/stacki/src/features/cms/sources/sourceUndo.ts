import { createContext, useContext } from 'react';
import type { MessageKey } from '../../../../shared/properties/i18n/messageRef';
import type { DescribedTranslator, Translator } from '../../../lib/i18n/localeContext';
import { revertSourceStep } from '../../../ipc/remoteSource';

export interface SourceUndoCommand {
  readonly label: string;
  readonly undo: () => Promise<void>;
  readonly redo: () => Promise<void>;
}

export type RecordSourceUndo = (command: SourceUndoCommand) => void;

export const SourceUndoContext = createContext<RecordSourceUndo | undefined>(undefined);

export function useSourceUndo(): RecordSourceUndo | undefined {
  return useContext(SourceUndoContext);
}

export function recordSourceStep(
  record: RecordSourceUndo | undefined,
  step: {
    readonly projectPath: string;
    readonly token: string;
    readonly label: MessageKey;
    readonly translate: Translator;
    readonly translateDescribed: DescribedTranslator;
    readonly after: () => void;
  },
): void {
  if (record === undefined) {
    return;
  }
  const replay = (direction: 'undo' | 'redo') => async () => {
    const result = await revertSourceStep(step.projectPath, step.token, direction);
    step.after();
    if (!result.ok) {
      throw new Error(step.translateDescribed(result));
    }
  };
  record({ label: step.translate(step.label), undo: replay('undo'), redo: replay('redo') });
}
