import { assert } from '../../../../shared/core/assert';
import type { GridPoint } from './gridSelection';
import type { CellState } from './tableTypes';

export type GridEditing =
  | { readonly kind: 'none' }
  | { readonly kind: 'inline'; readonly at: GridPoint; readonly initial: string; readonly edit: 'text' | 'number' }
  | { readonly kind: 'longtext'; readonly at: GridPoint; readonly initial: string }
  | { readonly kind: 'choice'; readonly at: GridPoint; readonly query: string }
  | { readonly kind: 'sheet'; readonly at: GridPoint; readonly row: number; readonly column: string }
  | { readonly kind: 'bulk' };

export type EditStart = GridEditing | { readonly kind: 'toggle' } | { readonly kind: 'open' };

export interface EditRequest {
  readonly at: GridPoint;
  readonly row: number;
  readonly column: string;
  readonly nameColumn: boolean;
  readonly typed: string | undefined;
  readonly coarse: boolean;
  readonly text: () => string;
}

export function editStart(state: CellState, request: EditRequest): EditStart {
  assert(request.row >= 0, 'editStart: rows start at zero');
  assert(request.typed === undefined || request.typed.length > 0, 'editStart: a typed start carries what was typed');
  if (state.loading) {
    return { kind: 'none' };
  }
  if (request.nameColumn) {
    return request.typed === undefined ? { kind: 'open' } : { kind: 'none' };
  }
  const sheet: GridEditing = { kind: 'sheet', at: request.at, row: request.row, column: request.column };
  switch (state.edit) {
    case 'locked':
      return { kind: 'none' };
    case 'toggle':
      return request.typed === undefined ? { kind: 'toggle' } : { kind: 'none' };
    case 'text':
    case 'number':
      if (request.coarse) {
        return sheet;
      }
      return { kind: 'inline', at: request.at, initial: request.typed ?? request.text(), edit: state.edit };
    case 'longtext':
      if (request.coarse) {
        return sheet;
      }
      return { kind: 'longtext', at: request.at, initial: request.typed ?? request.text() };
    case 'choice':
      if (request.coarse) {
        return sheet;
      }
      return { kind: 'choice', at: request.at, query: request.typed ?? '' };
    case 'sheet':
      if (request.typed !== undefined && state.pasteable && !request.coarse) {
        return { kind: 'inline', at: request.at, initial: request.typed, edit: 'text' };
      }
      return sheet;
    default: {
      const exhaustive: never = state.edit;
      return exhaustive;
    }
  }
}

export function editedPoint(editing: GridEditing): GridPoint | undefined {
  switch (editing.kind) {
    case 'inline':
    case 'longtext':
    case 'choice':
    case 'sheet':
      return editing.at;
    case 'none':
    case 'bulk':
      return undefined;
    default: {
      const exhaustive: never = editing;
      return exhaustive;
    }
  }
}
