import { assert } from '../../../../shared/core/assert';
import { envEntries, parseEnvFile } from '../../../../shared/properties/envFile';
import { SECRETS_FILE_DEFAULT } from '../../../../shared/properties/secrets';
import { readProjectFile, type FileChange } from '../sourceSteps';

export const ENV_EXAMPLE_FILE = '.env.example';

export function envNames(projectRoot: string): readonly string[] {
  const text = readProjectFile(projectRoot, SECRETS_FILE_DEFAULT);
  if (text === undefined) {
    return [];
  }
  const parsed = parseEnvFile(text);
  return parsed.ok ? envEntries(parsed.value).map((entry) => entry.name) : [];
}

export function envExampleChange(projectRoot: string, env: string): FileChange | undefined {
  assert(/^[A-Z_][A-Z0-9_]*$/.test(env), 'envExampleChange: a variable name was checked at the boundary');
  const before = readProjectFile(projectRoot, ENV_EXAMPLE_FILE);
  if (before === undefined) {
    return undefined;
  }
  const named = before.split(/\r?\n/).some((line) => new RegExp(`^\\s*(?:export\\s+)?${env}\\s*=`).test(line));
  if (named) {
    return undefined;
  }
  const lead = before.length === 0 || before.endsWith('\n') ? before : `${before}\n`;
  const after = `${lead}${env}=\n`;
  assert(after.startsWith(before), 'envExampleChange: the file is only added to');
  return { file: ENV_EXAMPLE_FILE, before, after };
}
