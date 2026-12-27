import type { DbClient, ReadClient } from '@/db/client/db-client';
import { WAITING_OF_LOAN } from '@/db/repositories/loan-statements';
import { failReads, PAYMENT_CHECK } from '@/db/testing';

/** The storage of an open app: what its hooks read with, and what the Save Tracker writes with. */
export interface Storage {
  readonly reads: ReadClient;
  readonly writes: DbClient;
}

/** Breaks storage at one point of a payment; returns how to make it work again. */
type Fault = (storage: Storage) => () => void;

const down = () => Promise.reject(new Error('storage is down'));
const BREAK_MARKERS =
  "CREATE TRIGGER broken BEFORE INSERT ON delete_markers BEGIN SELECT RAISE(ABORT, 'broken'); END";
/** How many reads a run makes between two payments (`readRun`). */
const RUN_READS = 4;

/** Replaces every write of `writes`; the given `write` is the one that works. */
function breakWrites(
  { writes }: Storage,
  broken: (write: DbClient['transaction']) => DbClient['transaction'],
): () => void {
  const works = writes.transaction.bind(writes);
  writes.transaction = broken(works);
  return () => {
    writes.transaction = works;
  };
}

/** Once a payment was checked, the next `spared` reads go well and every later one fails. */
const readsAfterCheck =
  (spared: number): Fault =>
  ({ reads }) => {
    const works = reads.query;
    const query: ReadClient['query'] = works.bind(reads);
    let seen: number | null = null;
    reads.query = (sql, params) => {
      if (seen !== null) {
        seen += 1;
        if (seen > spared) return down();
      }
      return query<never>(sql, params).finally(() => {
        if (sql.includes(PAYMENT_CHECK)) seen ??= 0;
      });
    };
    return () => {
      reads.query = works;
    };
  };

/** Where storage can fail around one payment, in the order of time. */
export const FAULTS = {
  'a read before the write': ({ reads }) => failReads(reads, WAITING_OF_LOAN),
  'the write, at once': (storage) => breakWrites(storage, () => down),
  // The payment row is in by then: the whole write must roll back.
  'the write, halfway': (storage) =>
    breakWrites(storage, (write) => async (statements) => {
      await write([{ sql: BREAK_MARKERS }]);
      await write(statements).finally(() => write([{ sql: 'DROP TRIGGER broken' }]));
    }),
  'only the answer of a saved write': (storage) =>
    breakWrites(storage, (write) => async (statements) => {
      await write(statements);
      await down();
    }),
  'everything from a saved write on': (storage) => {
    const { reads, writes } = storage;
    const works = reads.query;
    const mend = breakWrites(storage, (write) => async (statements) => {
      reads.query = down;
      writes.transaction = down;
      await write(statements);
      await down();
    });
    return () => {
      mend();
      reads.query = works;
    };
  },
  'the check, once': ({ reads }) => failReads(reads, PAYMENT_CHECK),
  'the check, three times': ({ reads }) => failReads(reads, PAYMENT_CHECK, 3),
  'every read after the check': readsAfterCheck(0),
  'every read after the run': readsAfterCheck(RUN_READS),
} satisfies Record<string, Fault>;

export type FaultName = keyof typeof FAULTS;
