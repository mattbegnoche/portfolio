
import { assert } from '../../../shared/core/assert';
import { LIMITS } from '../../../shared/core/limits';

const FS_PREFIX = '/@fs/';
const PATH_STEPS_MAX = 64;

export function imageAddressSpec(
  address: string,
  site: { readonly projectPath: string | undefined; readonly fromFile: string | undefined },
): string | undefined {
  assert(address.length <= LIMITS.attrCharsMax, 'imageAddressSpec: an address is bounded');
  const { projectPath, fromFile } = site;
  if (projectPath === undefined || fromFile === undefined) {
    return undefined;
  }
  const target = projectFileOf(address, projectPath);
  if (target === undefined) {
    return undefined;
  }
  const from = fromFile.startsWith('/') ? fromFile : `${projectPath}/${fromFile}`;
  const spec = relativeSpec(directoryOf(from), target);
  assert(spec.startsWith('.'), 'imageAddressSpec: a relative specifier');
  return spec;
}

function projectFileOf(address: string, projectPath: string): string | undefined {
  const bare = decoded((address.split(/[?#]/)[0] ?? '').trim());
  if (bare.startsWith(FS_PREFIX)) {
    const absolute = `/${bare.slice(FS_PREFIX.length).replace(/^\/+/, '')}`;
    return absolute.startsWith(`${projectPath}/`) ? absolute : undefined;
  }
  if (bare.startsWith('/src/')) {
    return `${projectPath}${bare}`;
  }
  return undefined;
}

function decoded(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

function directoryOf(file: string): string {
  return file.slice(0, Math.max(file.lastIndexOf('/'), 0));
}

function relativeSpec(from: string, to: string): string {
  const fromSteps = from.split('/').filter((step) => step !== '');
  const toSteps = to.split('/').filter((step) => step !== '');
  assert(fromSteps.length <= PATH_STEPS_MAX, 'relativeSpec: the path is bounded');
  let shared = 0;
  while (shared < fromSteps.length && shared < toSteps.length - 1 && fromSteps[shared] === toSteps[shared]) {
    shared++;
  }
  const up = fromSteps.length - shared;
  const down = toSteps.slice(shared).join('/');
  return up === 0 ? `./${down}` : `${'../'.repeat(up)}${down}`;
}
