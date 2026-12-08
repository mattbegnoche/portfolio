
import { assert } from '../../../shared/core/assert';
import { IMPORTED_FILES_PART, IMPORTS_PART, isFrontmatterPart } from '../../editor/dataParts';
import { LIMITS } from '../../../shared/core/limits';
import type { Translator } from '../../../shared/properties/i18n/messageRef';
import { ENGLISH_TRANSLATE } from '../../../shared/properties/i18n/englishTranslator';
import { dataFileOfSection, sectionHeading, type DataOrigin } from './dataPickerModel';

export const PROJECT_FILES_GROUP = 'project-files';

const PART_ORDER: readonly string[] = [IMPORTS_PART, IMPORTED_FILES_PART];

export interface SlotNode {
  readonly path: string;
  readonly section?: string | undefined;
  readonly part?: string | undefined;
}

export interface Slot {
  readonly group: string | undefined;
  readonly part: string | undefined;
  readonly partKind: 'imports' | 'imported-files' | 'file' | undefined;
}

export function frontmatterPartKey(part: string): string {
  assert(isFrontmatterPart(part), 'frontmatterPartKey: a part of the frontmatter');
  return `frontmatter#${part}`;
}

export function slotOf(node: SlotNode): Slot {
  const file = dataFileOfSection(node.section);
  if (file !== undefined) {
    return { group: PROJECT_FILES_GROUP, part: node.section, partKind: 'file' };
  }
  if (node.section === 'frontmatter' && isFrontmatterPart(node.part)) {
    return { group: 'frontmatter', part: frontmatterPartKey(node.part), partKind: node.part };
  }
  return { group: node.section, part: undefined, partKind: undefined };
}

export function orderFrontmatterParts<Node extends SlotNode>(tree: readonly Node[]): readonly Node[] {
  assert(tree.length <= LIMITS.treeNodesMax, 'orderFrontmatterParts: the tree is bounded');
  const rank = (node: Node): number => {
    const found = node.part === undefined ? -1 : PART_ORDER.indexOf(node.part);
    return found + 1;
  };
  const out: Node[] = [];
  for (let start = 0; start < tree.length;) {
    const section = tree[start]?.section;
    let end = start;
    while (end < tree.length && tree[end]?.section === section) {
      end++;
    }
    const run = tree.slice(start, end);
    out.push(...(section === 'frontmatter' ? [...run].sort((left, right) => rank(left) - rank(right)) : run));
    start = end;
  }
  assert(out.length === tree.length, 'orderFrontmatterParts: every root is kept');
  return out;
}

export function foldKeysOf(node: SlotNode, folding: 'folded' | 'open'): { readonly group: string | undefined; readonly part: string | undefined } {
  const slot = slotOf(node);
  const folds = folding === 'folded';
  const groupFolds = folds && (slot.group === 'collections' || slot.group === PROJECT_FILES_GROUP);
  const partFolds = slot.partKind === 'file' ? folds : slot.part !== undefined;
  return { group: groupFolds ? slot.group : undefined, part: partFolds ? slot.part : undefined };
}

export function startOpenKeys(tree: readonly SlotNode[]): readonly string[] {
  return tree.some((node) => slotOf(node).partKind === 'imported-files') ? [frontmatterPartKey(IMPORTED_FILES_PART)] : [];
}

export function rootCountOf(tree: readonly SlotNode[], key: string): number {
  let count = 0;
  for (const node of tree) {
    const slot = slotOf(node);
    if (slot.group === key || slot.part === key) {
      count++;
    }
  }
  assert(count <= tree.length, 'rootCountOf: a count never exceeds the roots');
  return count;
}

export function partHeading(node: SlotNode, translate: Translator = ENGLISH_TRANSLATE): string | undefined {
  const slot = slotOf(node);
  switch (slot.partKind) {
    case 'imports':
      return translate('props.dataPicker.section.imports');
    case 'imported-files':
      return translate('props.dataPicker.section.importedFiles');
    case 'file': {
      const file = dataFileOfSection(node.section);
      assert(file !== undefined, 'partHeading: a project data file names its file');
      return file.startsWith('src/') ? file.slice('src/'.length) : file;
    }
    case undefined:
      return undefined;
    default: {
      const exhaustive: never = slot.partKind;
      return exhaustive;
    }
  }
}

export function partContext(node: SlotNode, origin: DataOrigin | undefined, translate: Translator = ENGLISH_TRANSLATE): string | undefined {
  const slot = slotOf(node);
  const part = partHeading(node, translate);
  if (part === undefined) {
    return undefined;
  }
  const group = slot.group === PROJECT_FILES_GROUP ? translate('props.dataPicker.section.projectFiles') : sectionHeading(slot.group ?? '', origin, translate);
  return group === undefined ? part : `${group} › ${part}`;
}
