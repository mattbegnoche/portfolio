import { assert } from '../../shared/core/assert';

export const TABLE_ACTIONS = ['rowBelow', 'columnAfter', 'deleteRow', 'deleteColumn'] as const;
export type TableAction = (typeof TABLE_ACTIONS)[number];

export interface CellPlace {
  readonly row: number;
  readonly column: number;
}

type Grid = readonly (readonly (HTMLTableCellElement | undefined)[])[];

function span(cell: HTMLTableCellElement, name: 'rowspan' | 'colspan', covers: number): void {
  assert(covers >= 1, 'A cell covers at least its own place');
  cell.setAttribute(name, String(covers));
}

function gridOf(table: HTMLTableElement): Grid {
  const rows = Array.from(table.rows);
  const grid: (HTMLTableCellElement | undefined)[][] = rows.map(() => []);
  rows.forEach((row, rowIndex) => {
    let column = 0;
    for (const cell of Array.from(row.cells)) {
      while (grid[rowIndex]?.[column] !== undefined) {
        column += 1;
      }
      const down = Math.min(Math.max(cell.rowSpan, 1), rows.length - rowIndex);
      const across = Math.max(cell.colSpan, 1);
      assert(down >= 1, 'A cell covers at least its own row');
      for (let below = 0; below < down; below += 1) {
        const target = grid[rowIndex + below];
        assert(target !== undefined, 'A cell covers rows of its table');
        for (let along = 0; along < across; along += 1) {
          target[column + along] = cell;
        }
      }
      column += across;
    }
  });
  return grid;
}

export function cellPlace(table: HTMLTableElement, cell: HTMLTableCellElement): CellPlace {
  const grid = gridOf(table);
  const row = Array.from(table.rows).findIndex((candidate) => candidate === cell.parentElement);
  const column = grid[row]?.indexOf(cell) ?? -1;
  assert(row >= 0, "The cell is in one of the table's rows");
  assert(column >= 0, 'The cell covers a column');
  return { row, column };
}

export function cellAt(table: HTMLTableElement, place: CellPlace): HTMLTableCellElement | undefined {
  const grid = gridOf(table);
  const row = grid[Math.min(place.row, grid.length - 1)];
  return row?.[Math.min(place.column, row.length - 1)];
}

export function editedTable(table: HTMLTableElement, action: TableAction, place: CellPlace): HTMLTableElement | undefined {
  const copy = table.cloneNode(true);
  assert(copy instanceof HTMLTableElement, 'A cloned table is a table');
  switch (action) {
    case 'rowBelow':
      insertRow(copy, place.row);
      break;
    case 'columnAfter':
      insertColumn(copy, place.column);
      break;
    case 'deleteRow':
      deleteRow(copy, place.row);
      break;
    case 'deleteColumn':
      deleteColumn(copy, place.column);
      break;
    default: {
      const exhaustive: never = action;
      return exhaustive;
    }
  }
  Array.from(copy.querySelectorAll('thead, tbody, tfoot'))
    .filter((section) => section.children.length === 0)
    .forEach((section) => section.remove());
  return Array.from(copy.rows).some((row) => row.cells.length > 0) ? copy : undefined;
}

function emptyCell(like: Element | undefined, tag: 'td' | 'th'): HTMLTableCellElement {
  assert(like !== undefined, 'A new cell is made beside one');
  const cell = like.ownerDocument.createElement(tag);
  const align = /(?:^|\s)(align-(?:left|center|right))(?:\s|$)/.exec(like.getAttribute('class') ?? '')?.[1];
  if (align !== undefined) {
    cell.setAttribute('class', align);
  }
  cell.append(like.ownerDocument.createElement('br'));
  return cell;
}

function insertRow(table: HTMLTableElement, after: number): void {
  const grid = gridOf(table);
  const rows = Array.from(table.rows);
  const row = rows[after];
  assert(row !== undefined, 'The row is in the table');
  const made = table.ownerDocument.createElement('tr');
  const grown = new Set<Element>();
  (grid[after] ?? []).forEach((cell, column) => {
    if (cell !== undefined && grid[after + 1]?.[column] === cell) {
      if (!grown.has(cell)) {
        span(cell, 'rowspan', cell.rowSpan + 1);
        grown.add(cell);
      }
    } else {
      made.append(emptyCell(cell, 'td'));
    }
  });
  const section = row.parentElement;
  assert(section !== null, 'A row has a parent');
  if (section.tagName !== 'THEAD') {
    row.after(made);
    return;
  }
  if (row.nextElementSibling !== null) {
    row.after(made);
    return;
  }
  const body = table.tBodies[0] ?? table.createTBody();
  body.prepend(made);
}

function insertColumn(table: HTMLTableElement, after: number): void {
  const grid = gridOf(table);
  const done = new Set<Element>();
  Array.from(table.rows).forEach((row, index) => {
    const cell = grid[index]?.[after] ?? row.cells[row.cells.length - 1];
    if (cell === undefined || done.has(cell)) {
      return;
    }
    done.add(cell);
    if (grid[index]?.[after + 1] === cell) {
      span(cell, 'colspan', cell.colSpan + 1);
    } else if (cell.parentElement === row) {
      cell.after(emptyCell(cell, cell.tagName === 'TH' ? 'th' : 'td'));
    } else {
      const before = (grid[index] ?? [])
        .slice(0, after)
        .reverse()
        .find((candidate) => candidate?.parentElement === row);
      const made = emptyCell(cell, 'td');
      if (before === undefined) {
        row.prepend(made);
      } else {
        before.after(made);
      }
    }
  });
}

function deleteRow(table: HTMLTableElement, index: number): void {
  const grid = gridOf(table);
  const rows = Array.from(table.rows);
  const row = rows[index];
  assert(row !== undefined, 'The row is in the table');
  const next = rows[index + 1];
  const done = new Set<Element>();
  (grid[index] ?? []).forEach((cell, column) => {
    if (cell === undefined || done.has(cell)) {
      return;
    }
    done.add(cell);
    if (cell.rowSpan <= 1) {
      return;
    }
    span(cell, 'rowspan', cell.rowSpan - 1);
    if (cell.parentElement === row && next !== undefined) {
      const following = (grid[index + 1] ?? []).slice(column + 1).find((candidate) => candidate?.parentElement === next);
      next.insertBefore(cell, following ?? null); // eslint-disable-line stacki/no-null -- insertBefore appends with null
    }
  });
  const headed = row.parentElement?.tagName === 'THEAD' && table.tHead?.rows.length === 1;
  row.remove();
  const first = table.rows[0];
  if (headed && first !== undefined) {
    for (const cell of Array.from(first.cells)) {
      const heading = emptyCell(cell, 'th');
      for (const attribute of Array.from(cell.attributes)) {
        heading.setAttribute(attribute.name, attribute.value);
      }
      heading.replaceChildren(...Array.from(cell.childNodes));
      cell.replaceWith(heading);
    }
    table.createTHead().append(first);
  }
}

function deleteColumn(table: HTMLTableElement, column: number): void {
  const grid = gridOf(table);
  const done = new Set<Element>();
  grid.forEach((cells) => {
    const cell = cells[column];
    if (cell === undefined || done.has(cell)) {
      return;
    }
    done.add(cell);
    if (cell.colSpan > 1) {
      span(cell, 'colspan', cell.colSpan - 1);
    } else {
      cell.remove();
    }
  });
}
