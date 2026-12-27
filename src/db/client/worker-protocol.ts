import type { SqlValue, Statement, TransactionOptions } from './db-client';
import type { Refusal } from './refused-write-error';

export type WorkerRequest =
  | { id: number; op: 'query'; sql: string; params: readonly SqlValue[] }
  | {
      id: number;
      op: 'transaction';
      statements: readonly Statement[];
      options?: TransactionOptions | undefined;
    }
  | { id: number; op: 'close' };

export type WorkerResponse =
  | { id: number; ok: true; rows: Record<string, SqlValue>[] }
  | { id: number; ok: false; reason: string }
  /** The write broke a rule and was rolled back: not a storage failure, so not to be tried again. */
  | { id: number; ok: false; refused: Refusal };

/** Sent once by the worker after it tried to open the database. */
export type WorkerBoot = { kind: 'boot'; ok: true } | { kind: 'boot'; ok: false; reason: string };

export type WorkerMessage = WorkerBoot | ({ kind: 'response' } & WorkerResponse);
