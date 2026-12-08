export const SETTING_TRACE_LIMITS = {
  hopsMax: 8,
  filesReadMax: 12,
  sourceCharsMax: 512_000,
  pathSegmentsMax: 4,
  keyCharsMax: 128,
  labelCharsMax: 200,
  filePathCharsMax: 500,
  valueCharsMax: 2048,
  literalCharsMax: 8192,
  summaryCharsMax: 200,
  envFilesMax: 6,
  undoEntriesMax: 32,
} as const satisfies Record<string, number>;
