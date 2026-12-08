import { assert } from '../../core/assert';
import { bareSpec, sectionOf } from './importGroup';
import { lineBreakOf, wholeLines } from './textChanges';
import type { FrontmatterInventory, ImportGroup, ManagerPlan } from './managerTypes';

export interface NewImport {
  readonly spec: string;
  readonly binding: string | undefined;
  readonly group: ImportGroup;
}

const SPEC_CHARS_MAX = 1024;

export function planAddImport(source: string, inventory: FrontmatterInventory, entry: NewImport): ManagerPlan {
  const frontmatter = inventory.frontmatter;
  assert(frontmatter !== undefined, 'An import is added to a page with frontmatter');
  if (entry.spec === '' || entry.spec.length > SPEC_CHARS_MAX || /["'\n\r\\]/.test(entry.spec)) {
    return { ok: false, problem: { code: 'not-an-asset', path: entry.spec } };
  }
  const quote = preferredQuote(inventory);
  const semicolon = inventory.imports.length === 0 || inventory.imports.some((existing) => existing.text.trimEnd().endsWith(';')) ? ';' : '';
  const attributes = bareSpec(entry.spec).toLowerCase().endsWith('.json') ? jsonAttributes(inventory) : undefined;
  const head = entry.binding === undefined ? 'import ' : `import ${entry.binding} from `;
  const line = `${head}${quote}${entry.spec}${quote}${attributes === undefined ? '' : ` ${attributes}`}${semicolon}`;
  const breakText = lineBreakOf(source);
  const section = sectionOf(entry.group);
  const sameSection = inventory.imports.filter((existing) => sectionOf(existing.group) === section);
  const anchor = sameSection[sameSection.length - 1] ?? inventory.imports[inventory.imports.length - 1];
  if (anchor === undefined) {
    const start = source.indexOf('\n', frontmatter.from - 1);
    const at = start === -1 || start >= frontmatter.to ? frontmatter.from : start + 1;
    return { ok: true, changes: [{ from: at, to: at, text: `${line}${breakText}` }] };
  }
  const after = wholeLines(source, anchor.statement);
  const endsLine = source.slice(0, after.to).endsWith('\n');
  const text = endsLine ? `${line}${breakText}` : `${breakText}${line}`;
  return { ok: true, changes: [{ from: after.to, to: after.to, text }] };
}

function preferredQuote(inventory: FrontmatterInventory): '"' | "'" {
  const single = inventory.imports.filter((existing) => existing.quote === "'").length;
  return single > inventory.imports.length - single ? "'" : '"';
}

function jsonAttributes(inventory: FrontmatterInventory): string | undefined {
  const written = inventory.imports.find((existing) => existing.attributes !== undefined && /\btype\s*:\s*["']json["']/.test(existing.attributes));
  return written?.attributes;
}
