import type { DbClient, SqlValue } from './db-client';
import { RefusedWriteError } from './refused-write-error';
import type { WorkerRequest, WorkerResponse } from './worker-protocol';

/** Takes one request to the database and brings back its rows. */
export type Send = (build: (id: number) => WorkerRequest) => Promise<Record<string, SqlValue>[]>;

/** The rows of an answer, or its failure as the error a caller gets. */
export function decodeResponse(response: WorkerResponse): Record<string, SqlValue>[] {
  if (response.ok) return response.rows;
  if ('refused' in response) throw new RefusedWriteError(response.refused);
  throw new Error(response.reason);
}

/** A client's reads and writes as worker requests. The worker and test clients both use it. */
export function workerCalls(send: Send): Pick<DbClient, 'query' | 'transaction'> {
  return {
    query<Row extends Record<string, SqlValue>>(sql: string, params: readonly SqlValue[] = []) {
      return send((id) => ({ id, op: 'query', sql, params })) as Promise<Row[]>;
    },
    async transaction(statements, options) {
      await send((id) => ({ id, op: 'transaction', statements, options }));
    },
  };
}
