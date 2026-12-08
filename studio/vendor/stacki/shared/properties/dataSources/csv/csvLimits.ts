
export const CSV_LIMITS = {
  bytesMax: 8 * 1024 * 1024,
  rowsMax: 5_000,
  columnsMax: 64,
  cellCharsMax: 10_000,
  headerCharsMax: 128,
  blankLinesMax: 1_000,
  sniffCharsMax: 64 * 1024,
  sniffRecordsMax: 50,
  typeSampleValuesMax: 200,
  longTextCharsMin: 200,
  editsMax: 10_000,
  loaderSourceBytesMax: 16 * 1024,
} as const satisfies Record<string, number>;
