
export const LINT_AUDITS_LIMITS = {
  deadlineMsMin: 1_000,
  deadlineMsMax: 30 * 60_000,
  readMsMax: 60_000,
  installMsMax: 10 * 60_000,
  undoEntriesMax: 32,
  detailCharsMax: 400,
} as const satisfies Record<string, number>;
