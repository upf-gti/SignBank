import { Injectable } from '@nestjs/common';

const MAX_FAILURES = 10;
const WINDOW_MS = 15 * 60 * 1000;

// Per-account limit on failed logins, on top of the per-IP throttle, so one
// account cannot be brute-forced from many addresses. In memory: one backend instance.
@Injectable()
export class LoginAttemptsService {
  private readonly failures = new Map<string, { count: number; since: number }>();

  isLocked(email: string): boolean {
    const entry = this.current(email);
    return !!entry && entry.count >= MAX_FAILURES;
  }

  recordFailure(email: string): void {
    const entry = this.current(email) ?? { count: 0, since: Date.now() };
    entry.count += 1;
    this.failures.set(this.key(email), entry);
  }

  reset(email: string): void {
    this.failures.delete(this.key(email));
  }

  private current(email: string) {
    const entry = this.failures.get(this.key(email));
    if (entry && Date.now() - entry.since > WINDOW_MS) {
      this.failures.delete(this.key(email));
      return undefined;
    }
    return entry;
  }

  private key(email: string): string {
    return email.trim().toLowerCase();
  }
}
