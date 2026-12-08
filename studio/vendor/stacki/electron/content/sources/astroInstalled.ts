import fs from 'node:fs';
import path from 'node:path';

import { assert } from '../../../shared/core/assert';
import { toRecord } from '../../../shared/core/record';
import { parseAstroVersion, type AstroVersion } from '../../../shared/properties/cmsSources/astroSupport';

const MANIFEST_BYTES_MAX = 256 * 1024;

export function installedAstroVersion(projectPath: string): AstroVersion | undefined {
  assert(path.isAbsolute(projectPath), 'An Astro version is read from a project by its full path');
  const file = path.join(projectPath, 'node_modules', 'astro', 'package.json');
  let text: string;
  try {
    if (fs.statSync(file).size > MANIFEST_BYTES_MAX) {
      return undefined;
    }
    text = fs.readFileSync(file, 'utf8');
  } catch {
    return undefined;
  }
  let manifest: unknown;
  try {
    manifest = JSON.parse(text);
  } catch {
    return undefined;
  }
  return parseAstroVersion(toRecord(manifest)?.['version']);
}
