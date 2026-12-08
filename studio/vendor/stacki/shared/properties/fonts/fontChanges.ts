import { boolean, digest, optional, record, text } from '../../core/boundary';
import type { Digest } from '../../core/brand';
import { ADVANCED_KEYS, entryCodeText, parseAdvancedEdit, type AdvancedEdit } from './fontAdvanced';
import { CATALOG_LIMITS } from './fontCatalog';
import { FONT_LIMITS } from './fontLimits';
import { FALLBACKS, type Fallback } from './fontNames';
import { isNewFontVariable } from './fontRename';
import {
  bounded,
  cssVariable,
  familyName,
  FONT_STYLES,
  oneOf,
  onlineWeight,
  OTHER_SETUP_KINDS,
  parseFontSource,
  parseUploadFace,
  projectFile,
  type FontSource,
  type OtherSetupKind,
  type UploadFace,
} from './fontsContract';

export type FontChangeRequest =
  | { readonly kind: 'rename'; readonly revision: Digest; readonly cssVariable: string; readonly family: string }
  | { readonly kind: 'variable'; readonly revision: Digest; readonly cssVariable: string; readonly to: string }
  | { readonly kind: 'styles'; readonly revision: Digest; readonly cssVariable: string; readonly weights: readonly number[]; readonly italic: boolean }
  | {
      readonly kind: 'faces';
      readonly revision: Digest;
      readonly cssVariable: string;
      readonly add: readonly UploadFace[];
      readonly remove: readonly string[];
      readonly deleteFiles: boolean;
    }
  | {
      readonly kind: 'replace';
      readonly revision: Digest;
      readonly cssVariable: string;
      readonly family: string;
      readonly fallback: Fallback;
      readonly source: FontSource;
      readonly deleteFiles: boolean;
    }
  | { readonly kind: 'remove'; readonly revision: Digest; readonly cssVariable: string; readonly deleteFiles: boolean }
  | { readonly kind: 'tag'; readonly revision: Digest; readonly cssVariable: string; readonly head: string }
  | { readonly kind: 'connect'; readonly revision: Digest; readonly role: string; readonly cssVariable: string }
  | {
      readonly kind: 'advanced';
      readonly revision: Digest;
      readonly cssVariable: string;
      readonly edit: AdvancedEdit;
      readonly also?: readonly AdvancedEdit[];
    }
  | { readonly kind: 'entry-code'; readonly revision: Digest; readonly cssVariable: string; readonly code: string }
  | {
      readonly kind: 'migrate';
      readonly revision: Digest;
      readonly setup: { readonly kind: OtherSetupKind; readonly file: string; readonly family: string };
      readonly head: string | undefined;
      readonly connectRoles: boolean;
    };

export type FontChangeKind = FontChangeRequest['kind'];

export const RECOVERY_ACTIONS = ['undo', 'keep'] as const;
export type RecoveryAction = (typeof RECOVERY_ACTIONS)[number];

export interface FontRecoverRequest {
  readonly action: RecoveryAction;
}

function weights(input: unknown): readonly number[] {
  const values = bounded(9, onlineWeight)(input);
  if (values.length === 0 || new Set(values).size !== values.length) {
    throw new Error('Weights are at least one, each once');
  }
  return values;
}

function roleVariable(input: unknown): string {
  return cssVariable(input);
}

function newVariable(input: unknown, from: string): string {
  const value = cssVariable(input);
  if (!isNewFontVariable(value)) {
    throw new Error('A new font variable is -- and lowercase words joined by dashes');
  }
  if (value === from) {
    throw new Error('A new font variable differs from the old one');
  }
  return value;
}

export function parseFontChangeRequest(input: unknown): FontChangeRequest {
  const value = record(input);
  const kind = oneOf(['rename', 'variable', 'styles', 'faces', 'replace', 'remove', 'tag', 'connect', 'advanced', 'entry-code', 'migrate'])(value['kind']);
  const revision = digest(value['revision']);
  switch (kind) {
    case 'rename':
      return { kind, revision, cssVariable: cssVariable(value['cssVariable']), family: familyName(value['family']) };
    case 'variable': {
      const from = cssVariable(value['cssVariable']);
      return { kind, revision, cssVariable: from, to: newVariable(value['to'], from) };
    }
    case 'styles':
      return { kind, revision, cssVariable: cssVariable(value['cssVariable']), weights: weights(value['weights']), italic: boolean(value['italic']) };
    case 'faces': {
      const add = bounded(FONT_LIMITS.batchFilesMax, parseUploadFace)(value['add']);
      const remove = bounded(FONT_LIMITS.facesMax, projectFile)(value['remove']);
      if (add.length + remove.length === 0) {
        throw new Error('A change of files adds or removes one');
      }
      return { kind, revision, cssVariable: cssVariable(value['cssVariable']), add, remove, deleteFiles: boolean(value['deleteFiles']) };
    }
    case 'replace':
      return {
        kind,
        revision,
        cssVariable: cssVariable(value['cssVariable']),
        family: familyName(value['family']),
        fallback: oneOf(FALLBACKS)(value['fallback']),
        source: parseFontSource(value['source']),
        deleteFiles: boolean(value['deleteFiles']),
      };
    case 'remove':
      return { kind, revision, cssVariable: cssVariable(value['cssVariable']), deleteFiles: boolean(value['deleteFiles']) };
    case 'tag':
      return { kind, revision, cssVariable: cssVariable(value['cssVariable']), head: projectFile(value['head']) };
    case 'connect':
      return { kind, revision, role: roleVariable(value['role']), cssVariable: cssVariable(value['cssVariable']) };
    case 'advanced': {
      const edit = parseAdvancedEdit(value['edit']);
      const raw = value['also'];
      if (raw === undefined) {
        return { kind, revision, cssVariable: cssVariable(value['cssVariable']), edit };
      }
      const also = bounded(ADVANCED_KEYS.length - 1, parseAdvancedEdit)(raw);
      if (new Set([edit.key, ...also.map((each) => each.key)]).size !== also.length + 1) {
        throw new Error('Each advanced setting is changed once in a step');
      }
      return { kind, revision, cssVariable: cssVariable(value['cssVariable']), edit, also };
    }
    case 'entry-code':
      return { kind, revision, cssVariable: cssVariable(value['cssVariable']), code: entryCodeText(value['code']) };
    case 'migrate': {
      const setup = record(value['setup']);
      return {
        kind,
        revision,
        setup: { kind: oneOf(OTHER_SETUP_KINDS)(setup['kind']), file: projectFile(setup['file']), family: familyName(setup['family']) },
        head: optional(projectFile)(value['head']),
        connectRoles: boolean(value['connectRoles']),
      };
    }
    default: {
      const exhaustive: never = kind;
      return exhaustive;
    }
  }
}

export function parseFontRecoverRequest(input: unknown): FontRecoverRequest {
  return { action: oneOf(RECOVERY_ACTIONS)(record(input)['action']) };
}


export const SAMPLE_LIMITS = {
  facesMax: 18,
  faceBytesMax: 2 * 1024 * 1024,
  totalBytesMax: 8 * 1024 * 1024,
  cacheFilesMax: 400,
} as const satisfies Record<string, number>;

export const SAMPLE_MISSING = ['no-file', 'not-downloaded', 'too-large', 'unreadable', 'online-off'] as const;
export type SampleMissing = (typeof SAMPLE_MISSING)[number];

export interface SampleFace {
  readonly weight: string;
  readonly style: (typeof FONT_STYLES)[number];
  readonly bytes: Uint8Array;
}

export type FontSample = { readonly kind: 'faces'; readonly faces: readonly SampleFace[] } | { readonly kind: 'missing'; readonly reason: SampleMissing };

export interface FontSampleRequest {
  readonly cssVariable: string;
  readonly online: boolean;
}

export interface FontFileSampleRequest {
  readonly file: string;
}

export function parseFontFileSampleRequest(input: unknown): FontFileSampleRequest {
  return { file: projectFile(record(input)['file']) };
}

export function parseFontSampleRequest(input: unknown): FontSampleRequest {
  const value = record(input);
  return { cssVariable: cssVariable(value['cssVariable']), online: boolean(value['online']) };
}

export function fontBytes(input: unknown, max: number): Uint8Array {
  if (!(input instanceof Uint8Array) || input.length < 12 || input.length > max) {
    throw new Error('Font bytes are a bounded typed array');
  }
  return input;
}

function parseSampleFace(input: unknown): SampleFace {
  const value = record(input);
  const weight = text(value['weight']);
  if (!/^\d{1,4}(?: \d{1,4})?$/.test(weight)) {
    throw new Error('A sample weight is a number or a range');
  }
  return { weight, style: oneOf(FONT_STYLES)(value['style']), bytes: fontBytes(value['bytes'], SAMPLE_LIMITS.faceBytesMax) };
}

export function parseFontSample(input: unknown): FontSample {
  const value = record(input);
  const kind = oneOf(['faces', 'missing'])(value['kind']);
  if (kind === 'missing') {
    return { kind, reason: oneOf(SAMPLE_MISSING)(value['reason']) };
  }
  const faces = bounded(SAMPLE_LIMITS.facesMax, parseSampleFace)(value['faces']);
  const total = faces.reduce((sum, face) => sum + face.bytes.length, 0);
  if (faces.length === 0 || total > SAMPLE_LIMITS.totalBytesMax) {
    throw new Error('A sample has a bounded number of faces');
  }
  return { kind, faces };
}

export function parseOnlinePreview(input: unknown): { readonly bytes: Uint8Array } {
  return { bytes: fontBytes(record(input)['bytes'], CATALOG_LIMITS.previewBytesMax) };
}
