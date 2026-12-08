import * as fs from 'fs';
import type { SlicedWork } from './slicedWork';

export function* directoryEntriesSliced(directory: string): SlicedWork<fs.Dirent[]> {
  const entries: fs.Dirent[] = [];
  const handle = fs.opendirSync(directory);
  try {
    for (let entry = handle.readSync(); entry !== null; entry = handle.readSync()) {
      entries.push(entry);
      yield;
    }
  } finally {
    handle.closeSync();
  }
  return entries.sort(byName);
}

function byName(left: fs.Dirent, right: fs.Dirent): number {
  if (left.name < right.name) {
    return -1;
  }
  if (left.name > right.name) {
    return 1;
  }
  return 0;
}
