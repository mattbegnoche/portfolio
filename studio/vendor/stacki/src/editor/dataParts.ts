
export const IMPORTS_PART = 'imports';
export const IMPORTED_FILES_PART = 'imported-files';

export type FrontmatterPart = typeof IMPORTS_PART | typeof IMPORTED_FILES_PART;

export function isFrontmatterPart(part: unknown): part is FrontmatterPart {
  return part === IMPORTS_PART || part === IMPORTED_FILES_PART;
}
