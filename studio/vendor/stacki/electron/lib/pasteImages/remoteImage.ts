import { assert } from '../../../shared/core/assert';
import { SAFE_FETCH_LIMITS, type SafeFetch } from '../safeFetch/safeFetch';

export interface RemoteFetch {
  readonly fetch: SafeFetch;
  readonly bytesMax: number;
  readonly timeoutMs: number;
}

export async function fetchRemoteImage(address: string, request: RemoteFetch): Promise<Buffer | undefined> {
  assert(request.bytesMax > 0, 'fetchRemoteImage: an image may hold some bytes');
  assert(request.bytesMax <= SAFE_FETCH_LIMITS.bodyBytesMax, 'fetchRemoteImage: the bound is within safeFetch’s');
  assert(request.timeoutMs >= SAFE_FETCH_LIMITS.totalTimeoutMsMin, 'fetchRemoteImage: the deadline is at least safeFetch’s minimum');
  const reply = await request.fetch({
    url: address,
    expect: 'image',
    redirects: 'follow',
    statuses: 'success',
    body: { mode: 'whole', bytesMax: request.bytesMax },
    secretHeaders: [],
    reach: 'public',
    timeoutMs: Math.min(request.timeoutMs, SAFE_FETCH_LIMITS.totalTimeoutMs),
  });
  if (!reply.ok) {
    return undefined;
  }
  assert(!reply.value.truncated, 'fetchRemoteImage: a whole body is never cut short');
  assert(reply.value.body.length <= request.bytesMax, 'fetchRemoteImage: the body is within its bound');
  return Buffer.from(reply.value.body.buffer, reply.value.body.byteOffset, reply.value.body.byteLength);
}
