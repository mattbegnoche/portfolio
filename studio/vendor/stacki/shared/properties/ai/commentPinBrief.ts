import { assert } from '../../core/assert';
import { toArray, toRecord } from '../../core/record';
import { isProjectRelativePath, parseDraftSegments, plainTextOf, type ComposerSegments } from './mentions';

const PINS_MAX = 40;
const IMAGES_PER_PIN_MAX = 4;

export const PIN_LIMITS = {
  pinsMax: PINS_MAX,
  commentCharsMax: 4_000,
  imagesPerPinMax: IMAGES_PER_PIN_MAX,
  boardImageCharsMax: PINS_MAX * 1_500_000,
  pinsPerSendMax: PINS_MAX,
  sendImagesMax: PINS_MAX * IMAGES_PER_PIN_MAX,
  subagentsAtOnceMax: PINS_MAX + 20,
  labelCharsMax: 120,
  canvasPathCharsMax: 4_096,
  tagCharsMax: 120,
  textCharsMax: 80,
  occurrenceMax: 100_000,
  breakpointPxMax: 20_000,
  numberMax: 9_999,
  imageNameCharsMax: 200,
  modelCharsMax: 200,
  questionCharsMax: 600,
  choicesMax: 6,
  choiceCharsMax: 160,
  questionScanCharsMax: 80_000,
  questionsPerTextMax: PINS_MAX,
} as const satisfies Record<string, number>;

export const SUBAGENT_MODELS = ['opus', 'sonnet', 'haiku', 'fable'] as const;

export const PIN_SEND_MODES = ['subagents', 'single'] as const;
export type PinSendMode = (typeof PIN_SEND_MODES)[number];


export interface PinWords {
  readonly comment: string;
  readonly segments?: ComposerSegments;
}

export function pinSegmentsField(input: unknown, comment: string): { readonly segments?: ComposerSegments } {
  if (input === undefined) {
    return {};
  }
  const parsed = parseDraftSegments(input);
  if (!parsed.ok || !parsed.value.some((segment) => segment.kind === 'chip')) {
    return {};
  }
  return plainTextOf(parsed.value) === comment ? { segments: parsed.value } : {};
}

export interface PinBriefEntry extends PinWords {
  readonly number: number;
  readonly pageLabel: string;
  readonly page: string;
  readonly elementLabel: string;
  readonly file: string;
  readonly locator: string;
  readonly tag: string;
  readonly text: string | undefined;
  readonly componentFile: string | undefined;
  readonly breakpointPx: number | undefined;
  readonly images: readonly number[];
  readonly model?: string;
  readonly modelName?: string;
}

export interface PinBrief {
  readonly mode: PinSendMode;
  readonly pins: readonly PinBriefEntry[];
}

export interface SentPin extends PinWords {
  readonly number: number;
  readonly pageLabel: string;
  readonly elementLabel: string;
  readonly image: number | undefined;
  readonly model?: string;
  readonly modelName?: string;
}

export function parsePinBrief(input: unknown): PinBrief {
  const value = object(input, 'brief');
  const mode = oneOf(value['mode'], PIN_SEND_MODES, 'brief.mode');
  const pins = list(value['pins'], PIN_LIMITS.pinsPerSendMax, 'brief.pins').map(parseBriefEntry);
  if (pins.length === 0) {
    throw new Error('brief.pins: expected at least one pin');
  }
  if (mode === 'single' && pins.length !== 1) {
    throw new Error('brief.pins: a single send carries one pin');
  }
  if (new Set(pins.map((pin) => pin.number)).size !== pins.length) {
    throw new Error('brief.pins: repeated number');
  }
  if (mode === 'subagents' && !pins.every((pin) => pin.model === undefined || isSubagentModel(pin.model))) {
    throw new Error('brief.pins: a subagent cannot run that model');
  }
  const images = pins.flatMap((pin) => pin.images);
  if (new Set(images).size !== images.length) {
    throw new Error('brief.pins: an image belongs to one pin');
  }
  assert(
    images.every((index) => index < PIN_LIMITS.sendImagesMax),
    'parsePinBrief: images index the attachments',
  );
  assert(pins.length <= PIN_LIMITS.pinsPerSendMax, 'parsePinBrief: a send is bounded');
  assert(images.length <= PIN_LIMITS.sendImagesMax, 'parsePinBrief: a send holds no more pictures than a full board');
  assert(PIN_LIMITS.subagentsAtOnceMax > pins.length, 'parsePinBrief: every pin of the send can run at once');
  return { mode, pins };
}

function parseBriefEntry(input: unknown): PinBriefEntry {
  const value = object(input, 'brief.pin');
  const breakpoint = value['breakpointPx'];
  const comment = text(value['comment'], PIN_LIMITS.commentCharsMax, 'brief.pin.comment');
  return {
    number: pinNumber(value['number']),
    comment,
    ...pinSegmentsField(value['segments'], comment),
    pageLabel: nonEmpty(value['pageLabel'], PIN_LIMITS.labelCharsMax, 'brief.pin.pageLabel'),
    page: projectFile(value['page'], 'brief.pin.page'),
    elementLabel: nonEmpty(value['elementLabel'], PIN_LIMITS.labelCharsMax, 'brief.pin.elementLabel'),
    file: projectFile(value['file'], 'brief.pin.file'),
    locator: locator(value['locator']),
    tag: nonEmpty(value['tag'], PIN_LIMITS.tagCharsMax, 'brief.pin.tag'),
    text: value['text'] === undefined ? undefined : text(value['text'], PIN_LIMITS.textCharsMax, 'brief.pin.text'),
    componentFile: value['componentFile'] === undefined ? undefined : projectFile(value['componentFile'], 'brief.pin.componentFile'),
    breakpointPx: breakpoint === undefined ? undefined : positive(breakpoint, PIN_LIMITS.breakpointPxMax, 'brief.pin.breakpointPx'),
    images: list(value['images'], PIN_LIMITS.imagesPerPinMax, 'brief.pin.images').map((index) =>
      bounded(count(index, 'brief.pin.image'), PIN_LIMITS.sendImagesMax - 1, 'brief.pin.image'),
    ),
    ...modelFields(value, 'brief.pin'),
  };
}

export function isSubagentModel(model: string): boolean {
  return SUBAGENT_MODELS.some((candidate) => candidate === model);
}

function modelFields(value: Record<string, unknown>, name: string): { readonly model?: string; readonly modelName?: string } {
  if (value['model'] === undefined) {
    return {};
  }
  return {
    model: nonEmpty(value['model'], PIN_LIMITS.modelCharsMax, `${name}.model`),
    modelName: nonEmpty(value['modelName'], PIN_LIMITS.modelCharsMax, `${name}.modelName`),
  };
}

export function sentPinsOf(brief: PinBrief): readonly SentPin[] {
  const sent = brief.pins.map((pin) => ({
    number: pin.number,
    comment: pin.comment,
    ...(pin.segments === undefined ? {} : { segments: pin.segments }),
    pageLabel: pin.pageLabel,
    elementLabel: pin.elementLabel,
    image: pin.images[0],
    ...(pin.model === undefined || pin.modelName === undefined ? {} : { model: pin.model, modelName: pin.modelName }),
  }));
  assert(sent.length === brief.pins.length, 'sentPinsOf: one sent pin per pin');
  return sent;
}

export function parseSentPins(input: unknown): readonly SentPin[] {
  const pins = list(input, PIN_LIMITS.pinsPerSendMax, 'sentPins').map((entry) => {
    const value = object(entry, 'sentPin');
    const image = value['image'];
    const comment = text(value['comment'], PIN_LIMITS.commentCharsMax, 'sentPin.comment');
    return {
      number: pinNumber(value['number']),
      comment,
      ...pinSegmentsField(value['segments'], comment),
      pageLabel: nonEmpty(value['pageLabel'], PIN_LIMITS.labelCharsMax, 'sentPin.pageLabel'),
      elementLabel: nonEmpty(value['elementLabel'], PIN_LIMITS.labelCharsMax, 'sentPin.elementLabel'),
      image: image === undefined ? undefined : bounded(count(image, 'sentPin.image'), PIN_LIMITS.sendImagesMax - 1, 'sentPin.image'),
      ...modelFields(value, 'sentPin'),
    };
  });
  if (pins.length === 0) {
    throw new Error('sentPins: expected at least one pin');
  }
  assert(pins.length <= PIN_LIMITS.pinsPerSendMax, 'parseSentPins: a send is bounded');
  return pins;
}


export interface PinQuestion {
  readonly number: number;
  readonly question: string;
  readonly choices: readonly string[];
}

export const PIN_QUESTION_LEAD = 'Question for pin';

const QUESTION_LINE = /^\s*(?:#{1,6}\s+)?(?:\*\*)?question for pin\s*#?(\d{1,4})(?:\*\*)?\s*:(?:\*\*)?\s*(.*)$/iu;
const CHOICE_LINE = /^\s*(?:[-*•]|\d{1,2}[.)])\s+(.+)$/u;

export function pinQuestionsOf(message: string): readonly PinQuestion[] {
  const lines = message.slice(-PIN_LIMITS.questionScanCharsMax).split('\n');
  const questions: PinQuestion[] = [];
  for (let index = 0; index < lines.length && questions.length < PIN_LIMITS.questionsPerTextMax; index += 1) {
    const match = QUESTION_LINE.exec(lines[index] ?? '');
    if (match === null) {
      continue;
    }
    const number = Number(match[1]);
    const question = questionWords(match[2] ?? '', PIN_LIMITS.questionCharsMax);
    if (number >= 1 && question !== '') {
      questions.push({ number, question, choices: choicesUnder(lines, index + 1) });
    }
  }
  assert(questions.length <= PIN_LIMITS.questionsPerTextMax, 'pinQuestionsOf: bounded');
  return questions;
}

function choicesUnder(lines: readonly string[], from: number): readonly string[] {
  const choices: string[] = [];
  const start = (lines[from] ?? '').trim() === '' ? from + 1 : from;
  for (let index = start; index < lines.length && choices.length < PIN_LIMITS.choicesMax; index += 1) {
    const match = CHOICE_LINE.exec(lines[index] ?? '');
    const choice = match === null ? '' : questionWords(match[1] ?? '', PIN_LIMITS.choiceCharsMax);
    if (choice === '') {
      break;
    }
    if (!choices.includes(choice)) {
      choices.push(choice);
    }
  }
  assert(choices.length <= PIN_LIMITS.choicesMax, 'choicesUnder: bounded');
  return choices;
}

function questionWords(words: string, charsMax: number): string {
  const plain = words
    .replace(/\*\*|`/gu, '')
    .replace(/\s+/gu, ' ')
    .trim();
  return plain.length <= charsMax ? plain : `${plain.slice(0, charsMax - 1)}…`;
}

export function pinImageNote(
  pin: Pick<PinBriefEntry, 'number' | 'breakpointPx'>,
  image: { readonly position: number; readonly kind: 'crop' | 'added' },
): string {
  assert(image.position >= 1, 'pinImageNote: images count from one');
  const what = image.kind === 'crop' ? 'the pinned area as the canvas showed it' : 'an image the person added';
  const width = pin.breakpointPx === undefined ? '' : `, canvas ${pin.breakpointPx}px wide`;
  return `Pin ${pin.number}, image ${image.position}: ${what}${width}`;
}

export function pinNumberOfTitle(title: string): number | undefined {
  const match = /^\s*\**\s*pin\s*#?\s*(\d{1,4})\b/iu.exec(title);
  if (match === null) {
    return undefined;
  }
  const number = Number(match[1]);
  return Number.isSafeInteger(number) && number >= 1 && number <= PIN_LIMITS.numberMax ? number : undefined;
}

export function withoutPinNumber(title: string): string {
  const match = /^\s*\**\s*pin\s*#?\s*\d{1,4}\s*\**\s*[:.\-–—]\s*/iu.exec(title);
  if (match === null) {
    return title;
  }
  const rest = title.slice(match[0].length).trim();
  return rest === '' ? title : rest;
}


function pinNumber(input: unknown): number {
  const value = count(input, 'pin.number');
  if (value < 1 || value > PIN_LIMITS.numberMax) {
    throw new Error('pin.number: out of range');
  }
  return value;
}

function object(input: unknown, name: string): Record<string, unknown> {
  const value = toRecord(input);
  if (value === undefined) {
    throw new Error(`${name}: expected object`);
  }
  return value;
}

function list(input: unknown, max: number, name: string): readonly unknown[] {
  const values = toArray(input);
  if (values === undefined) {
    throw new Error(`${name}: expected array`);
  }
  if (values.length > max) {
    throw new Error(`${name}: exceeds limit`);
  }
  return values;
}

function text(input: unknown, max: number, name: string): string {
  if (typeof input !== 'string') {
    throw new Error(`${name}: expected string`);
  }
  if (input.length > max) {
    throw new Error(`${name}: exceeds limit`);
  }
  return input;
}

function nonEmpty(input: unknown, max: number, name: string): string {
  const value = text(input, max, name);
  if (value.trim().length === 0) {
    throw new Error(`${name}: expected non-empty text`);
  }
  return value;
}

function projectFile(input: unknown, name: string): string {
  const value = text(input, PIN_LIMITS.canvasPathCharsMax, name);
  if (!isProjectRelativePath(value)) {
    throw new Error(`${name}: expected a project-relative path`);
  }
  return value;
}

function locator(input: unknown): string {
  const value = text(input, PIN_LIMITS.canvasPathCharsMax, 'locator');
  if (!/^\d+(?:\.\d+)*$/u.test(value)) {
    throw new Error('locator: expected child indexes');
  }
  return value;
}

function count(input: unknown, name: string): number {
  if (typeof input !== 'number' || !Number.isSafeInteger(input) || input < 0) {
    throw new Error(`${name}: expected nonnegative integer`);
  }
  return input;
}

function bounded(value: number, max: number, name: string): number {
  if (value > max) {
    throw new Error(`${name}: exceeds limit`);
  }
  return value;
}

function positive(input: unknown, max: number, name: string): number {
  const value = bounded(count(input, name), max, name);
  if (value === 0) {
    throw new Error(`${name}: expected a positive width`);
  }
  return value;
}

function oneOf<T extends string>(input: unknown, allowed: readonly T[], name: string): T {
  const found = allowed.find((candidate) => candidate === input);
  if (found === undefined) {
    throw new Error(`${name}: unknown value`);
  }
  return found;
}
