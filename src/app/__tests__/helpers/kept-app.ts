import { saveKeys, type StartupResult, type Statement } from '@/db';
import { RefusedWriteError } from '@/db/client/refused-write-error';
import { UNSAVED_KEY } from '@/db/save/save-tracker';
import { createMemoryClient, createMemoryStorage, failReads, PAYMENT_CHECK } from '@/db/testing';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, vi } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './render-app';

export const KEPT_LINE = '1 change not saved. Retrying…';

/** The whole app at `path` over storage that a test can break, slow and mend. */
export async function openKeptApp(path: string, seed: readonly Statement[]) {
  const client = await createMemoryClient();
  const storage = createMemoryStorage();
  const base = memoryStart([...ONBOARDED, ...seed], storage, () => Promise.resolve(client));
  const opened: Extract<StartupResult, { kind: 'ready' }>['database'][] = [];
  const { router } = renderApp({
    path,
    start: async () => {
      const result = await base();
      if (result.kind === 'ready') opened.push(result.database);
      return result;
    },
  });
  const [user, works] = [
    userEvent.setup({ advanceTimers: vi.advanceTimersByTime }),
    client.transaction.bind(client),
  ];
  const settle = () => act(() => new Promise<void>((done) => setTimeout(done, 150)));
  let restoreReads: () => void = () => undefined;
  /** The Save Tracker tries what it kept, as it does every 30 s. */
  const retry = async () => {
    await act(async () => {
      await opened[0]?.tracker.write(saveKeys.preference('retry'), [
        { sql: 'DELETE FROM entries WHERE 0' },
      ]);
    });
    await settle();
  };
  return {
    user,
    settle,
    retry,
    query: client.query.bind(client),
    /**
     * The next `times` reads whose SQL holds `match` fail, after `after` of them went well: by
     * default the check after a write.
     */
    failNext: (times: number, match = PAYMENT_CHECK, after = 0) => {
      const reads = opened[0]?.client;
      if (reads === undefined) throw new Error('The app is not open yet.');
      restoreReads = failReads(reads, match, times, after);
    },
    /** The reads that `failNext` broke answer again. */
    readAgain: () => {
      restoreReads();
    },
    /** Every read whose SQL holds `match` answers `ms` later, or only the next `times`. */
    slowReads: (match: string, ms: number, times = Infinity) => {
      let left = times;
      const reads = opened[0]?.client;
      if (reads === undefined) throw new Error('The app is not open yet.');
      const read = reads.query.bind(reads);
      reads.query = async (sql, params) => {
        if (sql.includes(match) && left > 0) {
          left -= 1;
          await new Promise((done) => setTimeout(done, ms));
        }
        return read(sql, params);
      };
    },
    /** The person comes back to the window: what is shown is read again. */
    lookAgain: async () => {
      act(() => {
        window.dispatchEvent(new Event('visibilitychange'));
      });
      await settle();
    },
    /** Storage works, but `change` is written right before every write. */
    changeBefore: (change: Statement) => {
      client.transaction = async (statements, options) => {
        await works([change]);
        await works(statements, options);
      };
    },
    /** Storage works, and `change` is part of every write from here on, at its end. */
    changeWithin: (change: Statement) => {
      client.transaction = (statements, options) => works([...statements, change], options);
    },
    /** This tab hands over: every check that waits is tried one last time. */
    finish: () => act(async () => opened[0]?.tracker.finish()),
    /** What the next start is told was not saved. */
    unsavedAtNextStart: () => storage.get(UNSAVED_KEY),
    /** One change named `name` through the Save Tracker, as a screen hands it over. */
    write: (name: string, ...statements: Statement[]) =>
      act(async () => {
        await opened[0]?.tracker.write(saveKeys.preference(name), statements);
      }),
    /** Written past the Save Tracker, so before what it kept. */
    meanwhile: works,
    /** To a path, or one step back with -1. */
    go: (to: string | -1, state?: unknown) =>
      act(async () => {
        await (to === -1 ? router.navigate(-1) : router.navigate(to, { state }));
      }),
    /** Every write is refused. */
    refuse: () => {
      client.transaction = () => Promise.reject(new Error('disk full'));
    },
    /** Every write breaks a rule of the storage, so it is dropped and never tried again. */
    refuseForGood: (nameOf: (params: readonly unknown[]) => string = () => 'Zed Car') => {
      client.transaction = (statements) =>
        Promise.reject(
          new RefusedWriteError({
            code: 'account-gone',
            item: { type: 'loan', name: nameOf(statements.flatMap(({ params }) => params ?? [])) },
            others: 0,
          }),
        );
    },
    /** Storage works, but every write with `value` among its parameters is refused. */
    refuseOnly: (value: string) => {
      client.transaction = (statements, options) =>
        statements.some(({ params }) => params?.includes(value) === true)
          ? Promise.reject(new Error('disk full'))
          : works(statements, options);
    },
    /** The next write is saved, but its answer is lost. */
    loseAnswer: () => {
      client.transaction = async (statements, options) => {
        client.transaction = works;
        await works(statements, options);
        throw new Error('answer lost');
      };
    },
    /** The next write is saved, but its answer waits until the returned function is called. */
    holdAnswer: () => {
      let open: () => void = () => undefined;
      const gate = new Promise<void>((done) => {
        open = done;
      });
      client.transaction = async (statements, options) => {
        client.transaction = works;
        await works(statements, options);
        await gate;
      };
      return () => {
        open();
      };
    },
    /** The next write waits until the returned function is called, then it is saved. */
    hold: () => {
      let open: () => void = () => undefined;
      const gate = new Promise<void>((done) => {
        open = done;
      });
      client.transaction = async (statements, options) => {
        client.transaction = works;
        await gate;
        await works(statements, options);
      };
      return () => {
        open();
      };
    },
    /** The next write waits until the returned function is called, then it and all others fail. */
    holdThenFail: () => {
      let open: () => void = () => undefined;
      const gate = new Promise<void>((done) => {
        open = done;
      });
      client.transaction = async () => {
        await gate;
        throw new Error('disk full');
      };
      return () => {
        open();
      };
    },
    /** Counts reads and writes from here on; the returned function gives both. */
    countCalls: () => {
      const database = opened[0];
      if (database === undefined) throw new Error('The app is not open yet.');
      const reads = vi.spyOn(database.client, 'query');
      let writes = 0;
      client.transaction = async (statements, options) => {
        writes += 1;
        await works(statements, options);
      };
      return () => ({ reads: reads.mock.calls.length, writes });
    },
    /** Storage works again, and what was kept is tried again. */
    mend: async () => {
      client.transaction = works;
      await retry();
    },
    /** Only this: storage works, nothing is tried yet. */
    work: () => {
      client.transaction = works;
    },
    /** This tab may save no more: what it kept is dropped. */
    stop: () => {
      act(() => opened[0]?.tracker.stop());
    },
    /** What this device kept is cleared away, as after "Clear data". */
    reset: () => {
      act(() => opened[0]?.tracker.reset());
    },
    unsaved: () => opened[0]?.tracker.getState().unsavedCount,
  };
}

/** The open dialog `name` whose write is kept: its button is off, Cancel is on, and it says why. */
export async function expectKept(name: string, button: string) {
  const dialog = within(screen.getByRole('dialog', { name }));
  expect(await dialog.findByText(KEPT_LINE)).toBeVisible();
  await waitFor(() => {
    expect(dialog.getByRole('button', { name: 'Cancel' })).toBeEnabled();
  });
  expect(dialog.getByRole('button', { name: button })).toBeDisabled();
}
