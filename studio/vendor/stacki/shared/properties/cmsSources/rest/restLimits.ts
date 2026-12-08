export const REST_SOURCE_LIMITS = {
  bodyBytesMax: 8 * 1024 * 1024,
  itemsMax: 5_000,
  jsonDepthMax: 64,
  listDepthMax: 4,
  listsMax: 20,
  listNodesMax: 20_000,
  sampleItemsMax: 200,
  fieldsMax: 64,
  previewRowsMax: 20,
  previewCellCharsMax: 200,
  textCharsMax: 10_000,
  listItemsMax: 200,
  keyCharsMax: 128,
  pathCharsMax: 256,
  fieldPathSegmentsMax: 2,
  idCharsMax: 128,
  keyNameCharsMax: 64,
  keyValueCharsMax: 4096,
  requestTimeoutMs: 15_000,
  redirectsMax: 3,
  snapshotBytesMax: 16 * 1024 * 1024,
} as const satisfies Record<string, number>;

export const UNSAFE_KEYS: readonly string[] = ['__proto__', 'constructor', 'prototype'];

export function isUnsafeKey(key: string): boolean {
  return UNSAFE_KEYS.includes(key);
}
