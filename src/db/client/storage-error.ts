import type { DbError } from './db-client';
import { errorMessage } from './error-message';

/** A thrown `DbError`: carries the Error machinery and the `{ kind, reason }` shape. */
export class StorageError extends Error implements Extract<DbError, { kind: 'storage' }> {
  readonly kind = 'storage';
  readonly reason: string;

  constructor(cause: unknown) {
    const reason = errorMessage(cause);
    super(reason);
    this.reason = reason;
  }
}

/** The call was sent and no answer will come: what it wrote may have been stored. */
export class AnswerLostError extends StorageError {}
