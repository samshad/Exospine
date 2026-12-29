/** The only value types that cross the worker boundary. */
export type SqlValue = string | number | null;

export interface Statement {
  sql: string;
  params?: readonly SqlValue[];
}

export interface TransactionOptions {
  /**
   * Leaves out the check before the commit (`ledger-check.ts`): for the migrations, for a Backup
   * restore (an old wrong Transfer comes back too), and later for Sync, whose rows can arrive in
   * any order.
   */
  unchecked?: boolean;
}

export type DbError = { kind: 'storage'; reason: string } | { kind: 'not-owner' };

/**
 * The one typed door to the database. The browser backs it with a Web Worker,
 * tests back it with `:memory:`; both run the same `sqlite-engine.ts`.
 * Calls reject with an `Error` carrying the raw SQLite reason.
 */
export interface DbClient {
  query<Row extends Record<string, SqlValue>>(
    sql: string,
    params?: readonly SqlValue[],
  ): Promise<Row[]>;
  /**
   * All or nothing: one failed statement rolls the whole batch back. So does a broken rule, and
   * then it rejects with `RefusedWriteError`.
   */
  transaction(statements: readonly Statement[], options?: TransactionOptions): Promise<void>;
  close(): Promise<void>;
}

/**
 * What reads get: `query` without `transaction`. A narrower type, not a lock: `query` runs any SQL
 * text. Writes go through the Save Tracker; only `VACUUM` (`compact-database.ts`) and
 * `PRAGMA user_version` (`migrate.ts`) go through the `query` of the full `DbClient`.
 */
export type ReadClient = Pick<DbClient, 'query'>;
