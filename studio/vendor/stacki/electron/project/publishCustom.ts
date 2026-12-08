import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { err, ok, type Result } from '../../shared/core/result';
import { described, type Described } from '../../shared/properties/i18n/messageRef';
import { packageScriptNames } from '../../shared/properties/publishDeployLink';

const PACKAGE_BYTES_MAX = 1_048_576;

export async function readPackageScripts(root: string): Promise<readonly string[]> {
  const file = path.join(root, 'package.json');
  try {
    if ((await stat(file)).size > PACKAGE_BYTES_MAX) {
      return [];
    }
    return packageScriptNames(await readFile(file, 'utf8'));
  } catch {
    return [];
  }
}

export async function checkDeployScript(root: string, script: string): Promise<Result<undefined, Described>> {
  const scripts = await readPackageScripts(root);
  return scripts.includes(script) ? ok(undefined) : err(described('publish.custom.script.missing', { script }));
}
