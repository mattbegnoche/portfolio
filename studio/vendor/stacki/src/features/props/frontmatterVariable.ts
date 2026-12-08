
import { useSyncExternalStore } from 'react';
import { assert } from '../../../shared/core/assert';

export interface FrontmatterReveal {
  readonly name: string;
  readonly serial: number;
}

export type FrontmatterVariableOpener = (name: string) => boolean;

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;
const OPENERS_MAX = 4;

const openers: FrontmatterVariableOpener[] = [];
const listeners = new Set<() => void>();
let reveal: FrontmatterReveal | undefined;
let serial = 0;

export function registerFrontmatterVariableOpener(opener: FrontmatterVariableOpener): () => void {
  assert(openers.length < OPENERS_MAX, 'registerFrontmatterVariableOpener: openers are unregistered when their host unmounts');
  openers.push(opener);
  return () => {
    const index = openers.lastIndexOf(opener);
    if (index !== -1) {
      openers.splice(index, 1);
    }
  };
}

export function canOpenFrontmatterVariable(): boolean {
  return openers.length > 0;
}

export function openFrontmatterVariable(name: string): boolean {
  assert(IDENTIFIER.test(name), 'openFrontmatterVariable: a variable name');
  const opener = openers[openers.length - 1];
  if (opener === undefined) {
    return false;
  }
  const opened = opener(name);
  if (opened) {
    serial += 1;
    reveal = { name, serial };
    notify();
  }
  return opened;
}

export function useFrontmatterReveal(): FrontmatterReveal | undefined {
  return useSyncExternalStore(subscribe, currentReveal, currentReveal);
}

export function settleFrontmatterReveal(shown: FrontmatterReveal): void {
  if (reveal !== undefined && reveal.serial === shown.serial) {
    reveal = undefined;
    notify();
  }
}

function currentReveal(): FrontmatterReveal | undefined {
  return reveal;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notify(): void {
  for (const listener of listeners) {
    listener();
  }
}
