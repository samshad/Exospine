import type { GoalId } from '@/domain';
import { OTHER_TAB_TEXT, RESTORE_UNSAVED_TEXT } from '@/shared/lib/restore-clear-texts';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useDeleteGoal } from '../hooks/use-goal-delete';
import { useUpdateGoal } from '../hooks/use-goal-writes';
import { buildBackupSnapshot } from '../snapshot/export-snapshot';
import { restoreBackupSnapshot } from '../snapshot/restore-snapshot';
import { PAYMENT_CHECK } from '../testing/fail-reads';
import { goalStatement, testGoal } from '../testing/goal-fixture';
import { createMemoryClient, type MemoryClient } from '../testing/memory-client';
import { wrapperFor } from '../testing/query-wrapper';
import { payer, setUp } from './installment-race-setup';

/** SQL only the check after a guarded delete sends. */
const DELETE_CHECK = 'AND NOT EXISTS (SELECT 1 FROM recently_deleted WHERE id = ?)';

const UNSAVED = { ok: false, error: { code: 'unsaved-changes', message: RESTORE_UNSAVED_TEXT } };
const OTHER_TAB = { ok: false, error: { code: 'storage', message: OTHER_TAB_TEXT } };

afterEach(() => vi.useRealTimers());

type App = Awaited<ReturnType<typeof setUp>>;

/** `older`: before any payment. `after1`: as if only the first payment were stored, same stamps. */
type File = 'older' | 'after1' | 'after1-changed';

/** Two Record payments that storage refused and the Save Tracker kept; storage works again. */
async function kept(file: File = 'older') {
  const setup = await setUp();
  const older = JSON.stringify(await buildBackupSnapshot(setup.db));
  const image = (setup.db as MemoryClient).exportImage();
  // The storage under the tab: it refuses here, so that the kept statements are seen.
  const transaction = setup.db.transaction.bind(setup.db);
  const sent: Parameters<typeof transaction>[0][] = [];
  setup.db.transaction = (statements) => {
    sent.push(statements);
    return Promise.reject(new Error('disk busy'));
  };
  const pay = payer(setup.database, setup.first.id);
  await act(async () => {
    for (let n = 0; n < 2; n += 1) {
      await expect(pay.press(false)).rejects.toThrow('Not saved yet');
    }
  });
  setup.db.transaction = transaction;
  let rawText = older;
  if (file !== 'older') {
    const scratch = await createMemoryClient(image);
    await scratch.transaction(sent[0] ?? []);
    if (file === 'after1-changed') {
      await scratch.transaction([{ sql: 'UPDATE loans SET updated_at = updated_at + 1' }]);
    }
    rawText = JSON.stringify(await buildBackupSnapshot(scratch));
  }
  return { ...setup, rawText };
}

interface FileData {
  data: {
    entries: { kind: string; status: string; amount: number }[];
    goals: { name: string }[];
  };
}

const paidIn = ({ data }: FileData) =>
  data.entries
    .filter((row) => row.kind === 'loan-payment' && row.status === 'posted')
    .map((row) => row.amount);

/** A Restore with a Safety Backup; `sent` says whether each write was the Restore or another. */
function restore(app: App & { rawText: string }) {
  const files: FileData[] = [];
  const sent: ('restore' | 'write')[] = [];
  const transaction = app.db.transaction.bind(app.db);
  app.db.transaction = async (statements) => {
    const isRestore = statements.some((one) => one.sql.includes('DELETE FROM books'));
    await transaction(statements);
    sent.push(isRestore ? 'restore' : 'write');
  };
  const run = () =>
    restoreBackupSnapshot(app.database, {
      rawText: app.rawText,
      safetyBackup: true,
      downloadSafetyBackup: (_name, content) => {
        files.push(JSON.parse(content) as FileData);
      },
    });
  return { files, sent, run };
}

/** Holds every read holding `match` until `open`, or for good. */
function holdReads(app: App, match: string) {
  const { client } = app.database;
  const query = client.query.bind(client);
  let open: () => void = () => undefined;
  const gate = new Promise<void>((go) => (open = go));
  const held = { count: 0 };
  client.query = async (sql, params) => {
    if (sql.includes(match)) {
      held.count += 1;
      await gate;
    }
    return query(sql, params);
  };
  return { held, open };
}

/** The reads answer late, but well within the limit of the Restore. */
const soon = (open: () => void) => {
  setTimeout(open, 50);
};

/**
 * Presses, lets real time pass until the Restore has set its 5 s limit, and then lets the fake
 * clock run until the press has answered. A fake clock moved sooner is spent before the limit
 * exists. `duringTheWait` runs once the limit is set.
 */
async function pastTheLimit<T>(
  run: () => Promise<T>,
  duringTheWait?: () => Promise<void>,
): Promise<T> {
  // Not `vi.spyOn`: restoring a spy on a fake timer leaves the fake in place for the next test.
  const fake = globalThis.setTimeout;
  const timeouts = vi.fn<(ms: number | undefined) => void>();
  globalThis.setTimeout = Object.assign((...args: Parameters<typeof fake>) => {
    timeouts(args[1]);
    return fake(...args);
  }, fake);
  const answered = vi.fn();
  const press = run();
  void press.finally(answered);
  while (answered.mock.calls.length === 0 && !timeouts.mock.calls.some(([ms]) => ms === 5000)) {
    await vi.advanceTimersByTimeAsync(0);
  }
  globalThis.setTimeout = fake;
  await duringTheWait?.();
  for (let n = 0; n < 40 && answered.mock.calls.length === 0; n += 1) {
    await vi.advanceTimersByTimeAsync(500);
  }
  expect(answered).toHaveBeenCalled();
  return press;
}

describe('a Restore with changes that are planned again (#688)', () => {
  it('A: no order forced, the Safety Backup holds both payments', async () => {
    const app = await kept();
    const { files, sent, run } = restore(app);
    await act(async () => {
      await expect(run()).resolves.toMatchObject({ ok: true });
      await app.database.tracker.finish();
    });
    expect(files.map(paidIn)).toEqual([[25000, 25000]]);
    expect(sent.at(-1)).toBe('restore');
    expect(await app.payments()).toEqual([]);
  });

  it('B: a check held past the limit refuses the Restore, and both payments are saved', async () => {
    const app = await kept();
    const checks = holdReads(app, PAYMENT_CHECK);
    const { files, sent, run } = restore(app);
    vi.useFakeTimers();
    await act(async () => {
      expect(await pastTheLimit(run)).toEqual(UNSAVED);
      checks.open();
      await app.database.tracker.finish();
    });
    expect(checks.held.count).toBeGreaterThan(0);
    expect(files).toEqual([]);
    expect(sent).not.toContain('restore');
    expect(await app.payments()).toEqual([25000, 25000]);
  });

  it.each(['older', 'after1', 'after1-changed'] as const)(
    'C and D (%s): checks that answer late are waited for, so nothing is written on the restored data',
    async (file) => {
      const app = await kept(file);
      const checks = holdReads(app, PAYMENT_CHECK);
      const { files, sent, run } = restore(app);
      await act(async () => {
        soon(checks.open);
        await expect(run()).resolves.toMatchObject({ ok: true });
        await app.database.tracker.finish();
      });
      expect(checks.held.count).toBeGreaterThan(0);
      expect(files.map(paidIn)).toEqual([[25000, 25000]]);
      expect(sent.at(-1)).toBe('restore');
      expect(await app.payments()).toEqual(paidIn(JSON.parse(app.rawText) as FileData));
    },
  );

  it('a check that never answers reads as unsaved: no download, no write, no timer left', async () => {
    const app = await kept();
    holdReads(app, PAYMENT_CHECK);
    const { files, sent, run } = restore(app);
    vi.useFakeTimers();
    await act(async () => {
      expect(await pastTheLimit(run)).toEqual(UNSAVED);
    });
    expect(files).toEqual([]);
    expect(sent).not.toContain('restore');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('a tab stopped during the wait reads as another tab, with no download', async () => {
    const app = await kept();
    holdReads(app, PAYMENT_CHECK);
    const { files, sent, run } = restore(app);
    vi.useFakeTimers();
    await act(async () => {
      const stopped = async () => {
        await vi.advanceTimersByTimeAsync(1000);
        app.database.tracker.stop();
      };
      expect(await pastTheLimit(run, stopped)).toEqual(OTHER_TAB);
    });
    expect(files).toEqual([]);
    expect(sent).not.toContain('restore');
  });

  it('a payment still under way, and then held back, is in the Safety Backup', async () => {
    const setup = await setUp();
    const app = { ...setup, rawText: JSON.stringify(await buildBackupSnapshot(setup.db)) };
    const { files, sent, run } = restore(app);
    const { press } = payer(app.database, app.first.id);
    const held: (() => void)[] = [];
    app.disk.held = held;
    await act(async () => {
      const paying = press(false);
      await waitFor(() => {
        expect(held).toHaveLength(1);
      });
      // The Loan changes before the write is stored: the write is held back.
      await app.db.transaction([{ sql: 'UPDATE loans SET updated_at = updated_at + 1' }]);
      const restoring = run();
      app.disk.held = null;
      soon(() => held[0]?.());
      await expect(restoring).resolves.toMatchObject({ ok: true });
      await paying;
      await app.database.tracker.finish();
    });
    expect(files.map(paidIn)).toEqual([[25000]]);
    expect(sent.at(-1)).toBe('restore');
    expect(await app.payments()).toEqual([]);
  });

  it('a delete that is planned again is in the Safety Backup', async () => {
    const setup = await setUp();
    const goal = testGoal({ id: 'g-1' as GoalId, name: 'old' });
    await setup.db.transaction([goalStatement(goal)]);
    const app = { ...setup, rawText: JSON.stringify(await buildBackupSnapshot(setup.db)) };
    const { result } = renderHook(() => ({ edit: useUpdateGoal(), remove: useDeleteGoal() }), {
      wrapper: wrapperFor(app.database),
    });
    app.disk.failing = true;
    await act(async () => {
      await expect(result.current.edit.mutateAsync({ ...goal, name: 'new' })).rejects.toThrow(
        'Not saved yet',
      );
      await expect(result.current.remove.mutateAsync({ goalId: goal.id })).rejects.toThrow(
        'Not saved yet',
      );
    });
    app.disk.failing = false;
    const checks = holdReads(app, DELETE_CHECK);
    const { files, sent, run } = restore(app);
    await act(async () => {
      soon(checks.open);
      await expect(run()).resolves.toMatchObject({ ok: true });
      await app.database.tracker.finish();
    });
    expect(checks.held.count).toBeGreaterThan(0);
    expect(files.map((file) => file.data.goals)).toEqual([[]]);
    expect(sent.at(-1)).toBe('restore');
    expect(await app.db.query('SELECT name FROM goals')).toEqual([{ name: 'old' }]);
  });
});
