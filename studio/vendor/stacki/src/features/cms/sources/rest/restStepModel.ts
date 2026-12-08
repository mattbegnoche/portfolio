import { assert } from '../../../../../shared/core/assert';
import { kindOfType, type RestFieldType } from '../../../../../shared/properties/cmsSources/rest/restDetect';
import {
  keyEnvNameFor,
  parseKeyHeaderName,
  parseKeyParamName,
  parseKeyValue,
  type KeyProblem,
  type RestKey,
  type RestKeyPlacement,
} from '../../../../../shared/properties/cmsSources/rest/restKey';
import type { KeySend, PreviewKey, RestFieldSpec, RestPreview, RestSourceSpec } from '../../../../../shared/properties/cmsSources/rest/restSourceContract';

export interface RestStepState {
  readonly url: string;
  readonly send: RestKeyPlacement;
  readonly keyName: string;
  readonly keyValue: string;
  readonly keySaved: string | undefined;
  readonly keyEnv: string | undefined;
  readonly itemsPath: string | undefined;
  readonly preview: RestPreview | undefined;
  readonly dropped: readonly string[];
  readonly types: Readonly<Record<string, RestFieldType>>;
  readonly idField: string | undefined;
  readonly collection: string;
  readonly snapshot: 'save' | 'none' | undefined;
}

export const START: RestStepState = {
  url: '',
  send: 'none',
  keyName: '',
  keyValue: '',
  keySaved: undefined,
  keyEnv: undefined,
  itemsPath: undefined,
  preview: undefined,
  dropped: [],
  types: {},
  idField: undefined,
  collection: '',
  snapshot: undefined,
};

export function previewKeyOf(state: RestStepState): { readonly key: PreviewKey } | { readonly problem: KeyProblem } {
  if (state.send === 'none') {
    return { key: { kind: 'none' } };
  }
  const send = sendOf(state);
  if ('problem' in send) {
    return send;
  }
  if (state.keySaved !== undefined && state.keyValue === '') {
    return { key: { kind: 'saved', send: send.send, env: state.keySaved } };
  }
  const value = parseKeyValue(state.keyValue);
  return value.ok ? { key: { kind: 'typed', send: send.send, value: value.value } } : { problem: value.error };
}

function sendOf(state: RestStepState): { readonly send: KeySend } | { readonly problem: KeyProblem } {
  switch (state.send) {
    case 'none':
    case 'bearer':
      return { send: { kind: 'bearer' } };
    case 'header': {
      const name = parseKeyHeaderName(state.keyName);
      return name.ok ? { send: { kind: 'header', name: name.value } } : { problem: name.error };
    }
    case 'query': {
      const name = parseKeyParamName(state.keyName);
      return name.ok ? { send: { kind: 'query', name: name.value } } : { problem: name.error };
    }
    default: {
      const exhaustive: never = state.send;
      return exhaustive;
    }
  }
}

export function snapshotOn(state: RestStepState): boolean {
  return state.snapshot === undefined ? state.send === 'none' : state.snapshot === 'save';
}

export function typeOf(state: RestStepState, field: { readonly key: string; readonly guess: RestFieldType }): RestFieldType {
  return state.types[field.key] ?? field.guess;
}

export function keyEnvOf(state: RestStepState, envNames: readonly string[]): string {
  if (state.keyEnv !== undefined) {
    return state.keyEnv;
  }
  return keyEnvNameFor(state.collection === '' ? 'source' : state.collection, new Set(envNames));
}

export function specOf(state: RestStepState, envNames: readonly string[]): RestSourceSpec | undefined {
  const preview = state.preview;
  if (preview?.itemsPath === undefined || state.idField === undefined || collectionNameOf(state.collection) === undefined) {
    return undefined;
  }
  const keyed = previewKeyOf(state);
  if ('problem' in keyed) {
    return undefined;
  }
  const fields: RestFieldSpec[] = preview.fields
    .filter((field) => !state.dropped.includes(field.key) || field.key === state.idField)
    .map((field) => {
      const type = typeOf(state, field);
      return { key: field.key, path: field.path, kind: type === 'json' ? 'json' : kindOfType(type), type };
    });
  const address = fields.find((field) => field.key === state.idField);
  if (address === undefined || address.kind !== 'value') {
    return undefined;
  }
  const spec: RestSourceSpec = {
    collection: state.collection,
    url: state.url.trim(),
    itemsPath: preview.itemsPath,
    key: keyOf(keyed.key, keyEnvOf(state, envNames)),
    idField: state.idField,
    fields,
    snapshot: snapshotOn(state) ? 'save' : 'none',
  };
  assert(spec.fields.length > 0, 'A REST spec keeps at least its address field');
  return spec;
}

function keyOf(key: PreviewKey, env: string): RestKey {
  if (key.kind === 'none') {
    return { kind: 'none' };
  }
  switch (key.send.kind) {
    case 'bearer':
      return { kind: 'bearer', env };
    case 'header':
      return { kind: 'header', name: key.send.name, env };
    case 'query':
      return { kind: 'query', name: key.send.name, env };
    default: {
      const exhaustive: never = key.send;
      return exhaustive;
    }
  }
}

export function collectionNameOf(text: string): string | undefined {
  return /^[a-z][A-Za-z0-9]{0,63}$/.test(text) ? text : undefined;
}

export function collectionFromURL(text: string): string {
  if (!URL.canParse(text.trim())) {
    return '';
  }
  const words = new URL(text.trim()).pathname
    .split('/')
    .filter((part) => /[A-Za-z]/.test(part) && !/^v\d+$/i.test(part) && !/\.(?:json|php)$/i.test(part))
    .at(-1);
  if (words === undefined) {
    return '';
  }
  const parts = words.split(/[^A-Za-z0-9]+/).filter((part) => part.length > 0);
  const camel = parts.map((part, index) => (index === 0 ? part.toLowerCase() : part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())).join('');
  const name = /^[a-z]/.test(camel) ? camel.slice(0, 64) : '';
  return collectionNameOf(name) ?? '';
}

export function withPreview(state: RestStepState, preview: RestPreview): RestStepState {
  const keys = new Set(preview.fields.map((field) => field.key));
  const idField = state.idField !== undefined && keys.has(state.idField) ? state.idField : preview.idSuggestion;
  return {
    ...state,
    preview,
    itemsPath: preview.itemsPath,
    idField,
    dropped: state.dropped.filter((key) => keys.has(key)),
    collection: state.collection === '' ? collectionFromURL(state.url) : state.collection,
  };
}

export function stateOfSpec(spec: RestSourceSpec, saved: { readonly keySaved: boolean }): RestStepState {
  const key = spec.key;
  return {
    ...START,
    url: spec.url,
    send: key.kind,
    keyName: key.kind === 'header' || key.kind === 'query' ? key.name : '',
    keySaved: key.kind !== 'none' && saved.keySaved ? key.env : undefined,
    keyEnv: key.kind === 'none' ? undefined : key.env,
    itemsPath: spec.itemsPath,
    types: Object.fromEntries(spec.fields.map((field) => [field.key, field.type])),
    idField: spec.idField,
    collection: spec.collection,
    snapshot: spec.snapshot,
    dropped: [],
  };
}

export function droppedAgainst(preview: RestPreview, kept: readonly string[]): readonly string[] {
  return preview.fields.filter((field) => !kept.includes(field.key)).map((field) => field.key);
}
