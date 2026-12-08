
import { assert } from '../../../core/assert';
import { CSV_LIMITS } from './csvLimits';
import { isBlankRecord, tokenizeCsv } from './csvTokenize';
import { CSV_DELIMITER_CHARACTERS, CSV_DELIMITERS, type CsvDelimiter } from './csvTypes';

interface Score {
  readonly delimiter: CsvDelimiter;
  readonly agreement: number;
  readonly fields: number;
}

export function detectCsvDelimiter(text: string): CsvDelimiter {
  const sample = text.slice(0, CSV_LIMITS.sniffCharsMax);
  const scores = CSV_DELIMITERS.map((delimiter) => scoreOf(sample, delimiter));
  assert(scores.length === CSV_DELIMITERS.length, 'detectCsvDelimiter: every candidate is scored');
  let best: Score | undefined = undefined;
  for (const score of scores) {
    if (score.fields < 2) {
      continue;
    }
    if (best === undefined || better(score, best)) {
      best = score;
    }
  }
  return best === undefined ? 'comma' : best.delimiter;
}

function better(score: Score, best: Score): boolean {
  if (score.agreement !== best.agreement) {
    return score.agreement > best.agreement;
  }
  return score.fields > best.fields;
}

function scoreOf(sample: string, delimiter: CsvDelimiter): Score {
  const tokenized = tokenizeCsv(sample, {
    delimiter: CSV_DELIMITER_CHARACTERS[delimiter],
    limits: { columnsMax: sample.length + 1, cellCharsMax: sample.length + 1, recordsMax: CSV_LIMITS.sniffRecordsMax, blankLinesMax: sample.length + 1 },
    ending: 'sample',
  });
  assert(tokenized.ok, 'scoreOf: a sample never fails, it stops');
  const counts = tokenized.value.records.filter((record) => !isBlankRecord(record)).map((record) => record.fields.length);
  if (counts.length === 0) {
    return { delimiter, agreement: 0, fields: 0 };
  }
  const tally = new Map<number, number>();
  for (const fields of counts) {
    tally.set(fields, (tally.get(fields) ?? 0) + 1);
  }
  let fields = 0;
  let agreeing = 0;
  for (const [candidate, rows] of tally) {
    if (rows > agreeing || (rows === agreeing && candidate > fields)) {
      fields = candidate;
      agreeing = rows;
    }
  }
  assert(agreeing <= counts.length, 'scoreOf: the modal count is a count of sampled rows');
  return { delimiter, agreement: agreeing / counts.length, fields };
}
