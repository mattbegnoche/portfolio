import { createSafeFetcher, type SafeFetch } from './safeFetcher';

export type { SafeFetch, SafeFetchRequestInput, SafeResponse } from './safeFetcher';
export { SAFE_FETCH_LIMITS } from './safeFetchLimits';

let production: SafeFetch | undefined;

export const safeFetch: SafeFetch = (request) => {
  production ??= createSafeFetcher({ kind: 'production' });
  return production(request);
};
