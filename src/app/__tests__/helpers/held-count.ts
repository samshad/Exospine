/**
 * The app with the count of how often each Category was used held back, as on a slow device (#967).
 * Every other read answers as usual.
 */
import type { Statement } from '@/db';
import { holdReads } from '@/db/__tests__/helpers/hold-reads';
import { failReads } from '@/db/testing';
import { act, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { memoryStart, renderApp } from './render-app';

type Row = Record<string, string | number | null>;

/** Only the count groups the Entries by their Category. */
const COUNT_READ = 'GROUP BY category_id';

/** `failed`: every read of the count fails from the start, in place of being held. */
export function openCounting(
  path: string,
  seed: readonly Statement[],
  { held = true, failed = false } = {},
) {
  const base = memoryStart(seed);
  let result: Awaited<ReturnType<typeof base>> | undefined;
  let count: ReturnType<typeof holdReads> | undefined;
  const start = async () => {
    if (result === undefined) {
      result = await base();
      if (result.kind === 'ready') {
        const { client } = result.database;
        if (failed) failReads(client, COUNT_READ, Infinity);
        else if (held) count = holdReads(client, COUNT_READ);
      }
    }
    return result;
  };
  let app = renderApp({ path, start });
  return {
    /** A fresh start of the page that is open, or of another one, over the same database. */
    reload: (at = app.router.state.location.pathname + app.router.state.location.search) => {
      cleanup();
      app = renderApp({ path: at, start });
    },
    user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }),
    query: (sql: string): Promise<Row[]> => {
      if (result?.kind !== 'ready') throw new Error('not ready');
      return result.database.client.query<Row>(sql);
    },
    /** How many reads of the count wait now or have waited. */
    waiting: () => count?.held.count ?? 0,
    /** The count answers, and what it brings has reached the screen. */
    answer: async () => {
      count?.open();
      await act(() => new Promise<void>((done) => setTimeout(done, 100)));
    },
  };
}
