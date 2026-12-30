import { type Database, saveKeys, type Statement, startDatabase, type StartupResult } from '@/db';
import { createMemoryClient, createMemoryStorage, fixedOwnership } from '@/db/testing';
import { openFakeDrive } from '@/db/testing/fake-drive';
import { createFakeLoginPort } from '@/db/testing/fake-login-port';

/**
 * Switches a controlled database: reads whose SQL matches `failReads` reject, reads that match
 * `holdReads.match` wait for `holdReads.until` (a read still pending), and while `holdWrites` is
 * set every write waits for it (a write still in flight).
 */
export interface StartControl {
  failReads: RegExp | null;
  holdReads: { readonly match: RegExp; readonly until: Promise<unknown> } | null;
  holdWrites: Promise<unknown> | null;
}

/**
 * Like `memoryStart`, over a client whose reads can be made to fail or whose writes held, and whose Save
 * Tracker can be stopped so every later write is refused (as when another tab takes
 * the data).
 */
export function controlledStart(seed: readonly Statement[]): {
  start: () => Promise<StartupResult>;
  control: StartControl;
  stop: () => void;
  /** Runs statements through the Save Tracker, as another change made behind the open screen. */
  write: (statements: readonly Statement[]) => Promise<void>;
  /** Holds every later write in flight; call the returned function to let them run. */
  holdWrites: () => () => void;
} {
  const control: StartControl = { failReads: null, holdReads: null, holdWrites: null };
  let database: Database | null = null;
  const start = async (): Promise<StartupResult> => {
    const result = await startDatabase({
      checkSupport: () => Promise.resolve({ ok: true, value: true }),
      ownership: fixedOwnership(),
      openClient: async () => {
        const client = await createMemoryClient();
        return {
          ...client,
          query: (sql, params) => {
            const held = control.holdReads;
            if (held?.match.test(sql) === true) {
              return held.until.then(() => client.query(sql, params));
            }
            return control.failReads?.test(sql) === true
              ? Promise.reject(new Error('disk read failed'))
              : client.query(sql, params);
          },
          transaction: async (statements, options) => {
            await control.holdWrites;
            return client.transaction(statements, options);
          },
        };
      },
      requestPersistence: () => Promise.resolve(),
      storage: createMemoryStorage(),
      login: createFakeLoginPort(),
      drive: openFakeDrive,
    });
    if (result.kind === 'ready') {
      database = result.database;
      if (seed.length > 0) {
        const seeded = await database.tracker.write(saveKeys.preference('seed'), seed);
        if (!seeded.saved) throw new Error('test seed was not saved');
      }
    }
    return result;
  };
  return {
    start,
    control,
    stop: () => {
      database?.tracker.stop();
    },
    write: async (statements) => {
      const saved = await database?.tracker.write(saveKeys.preference('behind'), statements);
      if (saved?.saved !== true) throw new Error('test write was not saved');
    },
    holdWrites: () => {
      let release = (): void => undefined;
      control.holdWrites = new Promise((resolve) => {
        release = () => {
          resolve(undefined);
        };
      });
      return () => {
        release();
      };
    },
  };
}
