
import { assert } from './assert';

export function errorMessage(error: unknown, fallback: string): string {
  assert(fallback.length > 0, 'errorMessage: the fallback is a sentence');
  if (error instanceof Error) {
    if (error.message.length > 0) {
      return error.message;
    }
    return fallback;
  }
  return fallback;
}
