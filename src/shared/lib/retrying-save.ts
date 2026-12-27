import { toast } from 'sonner';

import { RefusedSaveError } from './refused-save';

/** A change the Save Tracker kept and retries every 30 s: not saved yet, but not lost. */
export class RetryingSaveError extends Error {
  readonly kind = 'storage';
  readonly reason = 'Not saved yet; retrying.';
  /** Resolves true once the Save Tracker saved the change, false when it was dropped (it broke a rule, this tab stopped, or the tracker was reset). */
  readonly settled: Promise<boolean>;
  /** Asked once `settled` gave false: why, or null when the lasting message says it (ADR 0048). */
  readonly whyNot: () => string | null;
  /** Resolves, before `settled`, when the change was sent but its check keeps failing: it may be saved. Else it never does. */
  readonly unchecked: Promise<void> | undefined;
  constructor(
    settled: Promise<boolean>,
    whyNot: () => string | null = () => null,
    unchecked?: Promise<void>,
  ) {
    super('Not saved yet; retrying.');
    this.settled = settled;
    this.whyNot = whyNot;
    this.unchecked = unchecked;
  }
}

/** The change was sent and saved, but the check of what it did kept failing: say so, and never write it again. */
export class UncheckedSaveError extends Error {
  constructor(cause: unknown) {
    super('Saved, but the check after it failed.', { cause });
  }
}

/** The person answered "Go back": nothing was written, and there is no error to show. */
export class DeclinedWriteError extends Error {
  constructor() {
    super('Not saved: you went back.');
  }
}

/** True when the change is still pending in the Save Tracker. */
export function isRetryingSave(error: unknown): error is RetryingSaveError {
  return error instanceof RetryingSaveError;
}

/**
 * Shows `message` as an error toast unless the change is still retrying; the save banner reports
 * that one (ADR 0024). Quiet too after "Go back". `description` adds a reason line under the message.
 * A refused change gives its own reason there, unless the message already holds it.
 */
export function toastIfNotKept(error: unknown, message: string, description?: string): void {
  if (isRetryingSave(error) || error instanceof DeclinedWriteError) return;
  const refused = error instanceof RefusedSaveError;
  const line = refused ? error.reason : description;
  if (line === undefined || (refused && message.includes(line))) toast.error(message);
  else toast.error(message, { description: line });
}
