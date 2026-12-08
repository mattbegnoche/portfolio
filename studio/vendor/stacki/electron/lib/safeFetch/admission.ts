import { assert } from '../../../shared/core/assert';
import { err, ok, type Result } from '../../../shared/core/result';
import { SAFE_FETCH_LIMITS } from './safeFetchLimits';

export type AdmissionProblem = 'busy' | 'rate-limited' | 'timeout';

export type Release = () => void;

export interface AdmissionLimits {
  readonly inFlightMax: number;
  readonly inFlightPerHostMax: number;
  readonly queueDepthMax: number;
  readonly perHostRequestsPerWindowMax: number;
  readonly rateWindowMs: number;
  readonly rateHostsTrackedMax: number;
}

interface Waiter {
  readonly host: string;
  readonly grant: (release: Release) => void;
}

export class Admission {
  private readonly limits: AdmissionLimits;
  private readonly now: () => number;
  private inFlight = 0;
  private readonly inFlightByHost = new Map<string, number>();
  private readonly waiters: Waiter[] = [];
  private readonly startsByHost = new Map<string, number[]>();

  constructor(limits: AdmissionLimits = SAFE_FETCH_LIMITS, now: () => number = Date.now) {
    assert(limits.inFlightPerHostMax <= limits.inFlightMax, 'Admission: a host cannot have more than the whole');
    assert(limits.queueDepthMax > 0, 'Admission: the queue has room');
    this.limits = limits;
    this.now = now;
  }

  async acquire(host: string, signal: AbortSignal): Promise<Result<Release, AdmissionProblem>> {
    if (!this.rateAllows(host)) {
      return err('rate-limited');
    }
    if (this.hasRoomFor(host)) {
      return ok(this.start(host));
    }
    if (this.waiters.length >= this.limits.queueDepthMax) {
      return err('busy');
    }
    return this.wait(host, signal);
  }

  snapshot(): { readonly inFlight: number; readonly queued: number } {
    return { inFlight: this.inFlight, queued: this.waiters.length };
  }

  private wait(host: string, signal: AbortSignal): Promise<Result<Release, AdmissionProblem>> {
    return new Promise((resolve) => {
      const waiter: Waiter = {
        host,
        grant: (release) => {
          signal.removeEventListener('abort', onAbort);
          resolve(ok(release));
        },
      };
      const onAbort = (): void => {
        const index = this.waiters.indexOf(waiter);
        assert(index >= 0, 'Admission: an aborted waiter is still queued');
        this.waiters.splice(index, 1);
        resolve(err('timeout'));
      };
      if (signal.aborted) {
        resolve(err('timeout'));
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });
      this.waiters.push(waiter);
      assert(this.waiters.length <= this.limits.queueDepthMax, 'Admission: the queue stays bounded');
    });
  }

  private hasRoomFor(host: string): boolean {
    if (this.inFlight < this.limits.inFlightMax) {
      return (this.inFlightByHost.get(host) ?? 0) < this.limits.inFlightPerHostMax;
    }
    return false;
  }

  private start(host: string): Release {
    this.inFlight += 1;
    this.inFlightByHost.set(host, (this.inFlightByHost.get(host) ?? 0) + 1);
    assert(this.inFlight <= this.limits.inFlightMax, 'Admission: in flight stays within the bound');
    let released = false;
    return () => {
      assert(!released, 'Admission: a slot is released once');
      released = true;
      this.finish(host);
    };
  }

  private finish(host: string): void {
    const count = this.inFlightByHost.get(host) ?? 0;
    assert(count > 0, 'Admission: a finished request was in flight');
    assert(this.inFlight > 0, 'Admission: the total was counting it');
    this.inFlight -= 1;
    if (count === 1) {
      this.inFlightByHost.delete(host);
    } else {
      this.inFlightByHost.set(host, count - 1);
    }
    const index = this.waiters.findIndex((waiter) => this.hasRoomFor(waiter.host));
    if (index >= 0) {
      const [next] = this.waiters.splice(index, 1);
      assert(next !== undefined, 'Admission: the found waiter exists');
      next.grant(this.start(next.host));
    }
  }

  private rateAllows(host: string): boolean {
    const now = this.now();
    const recent = (this.startsByHost.get(host) ?? []).filter((at) => now - at < this.limits.rateWindowMs);
    if (recent.length >= this.limits.perHostRequestsPerWindowMax) {
      this.startsByHost.set(host, recent);
      return false;
    }
    recent.push(now);
    this.startsByHost.delete(host);
    this.startsByHost.set(host, recent);
    if (this.startsByHost.size > this.limits.rateHostsTrackedMax) {
      const [oldest] = this.startsByHost.keys();
      assert(oldest !== undefined, 'Admission: a full map has a first key');
      this.startsByHost.delete(oldest);
    }
    assert(this.startsByHost.size <= this.limits.rateHostsTrackedMax, 'Admission: the rate table stays bounded');
    return true;
  }
}
