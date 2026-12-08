import { assert } from '../../shared/core/assert';
import { diffCodePatch } from '../../shared/engine/codePatch';
import type { Edit } from '../../shared/engine/editRequest';
import { planManagerEdit, type ManagerEditResult, type ManagerOperation } from '../../shared/engine/frontmatterManager/managerEdit';
import type { FileCode } from '../../shared/engine/variableRename';
import type { EditorModel } from './pageView';
import type { EditGesture } from './pageEdits';
import { predictedRename } from './predictedRename';

export function frontmatterManagerGesture(
  file: FileCode,
  operation: ManagerOperation,
): { readonly ok: true; readonly gesture: EditGesture } | { readonly ok: false; readonly result: Extract<ManagerEditResult, { readonly ok: false }> } {
  const checked = planManagerEdit(file, operation);
  if (!checked.ok) {
    return { ok: false, result: checked };
  }
  assert(checked.text !== file.source, 'A planned edit changes the page');
  const gesture: EditGesture = {
    coalesceKey: operation.kind === 'value' ? `frontmatter-value:${operation.name}` : undefined,
    urgency: operation.kind !== 'value',
    stream: undefined,
    request: (_refOf, origin) => {
      const planned = origin.source === file.source ? checked : planManagerEdit(origin, operation);
      if (!planned.ok) {
        return undefined;
      }
      const patch = diffCodePatch(origin.source, planned.text);
      if (!patch.ok || patch.value.length === 0) {
        return undefined;
      }
      const edit: Edit = { tag: 'code-patch', hunks: patch.value };
      return [edit];
    },
    apply: (model: EditorModel) => (operation.kind === 'rename' ? predictedRename(model, operation) : model),
  };
  return { ok: true, gesture };
}
