import { type GoalId, type SavedReport, type SavedReportId, utcMillis } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { useDeleteGoal, useUndoDeleteGoal } from '../hooks/use-goal-delete';
import { useUpdateGoal } from '../hooks/use-goal-writes';
import { useRestoreItem } from '../hooks/use-restore-writes';
import { useDeleteSavedReport, useUndoDeleteSavedReport } from '../hooks/use-saved-report-delete';
import { useUpdateSavedReport } from '../hooks/use-saved-report-writes';
import { useSaveTaxFiling } from '../hooks/use-tax-filing-save';
import { useUndoUnmarkTaxFiling, useUnmarkTaxFiling } from '../hooks/use-tax-filing-unmark';
import type { RowDeleteResult } from '../hooks/read-then-write';
import { listAllBinItems } from '../repositories/recently-deleted-repository';
import {
  createSavedReportStatements,
  listSavedReports,
} from '../repositories/saved-reports-repository';
import { failReads } from '../testing/fail-reads';
import { goalStatement, testGoal } from '../testing/goal-fixture';
import { wrapperFor } from '../testing/query-wrapper';
import { reportStateOf } from '../testing/saved-report-fixture';
import { taxFilingStatement, testTaxFiling } from '../testing/tax-filing-fixture';
import { setUp } from './installment-race-setup';

const goal = testGoal({ id: 'g-1' as GoalId, name: 'old' });
const report: SavedReport = {
  id: 'r-1' as SavedReportId,
  name: 'Tax',
  state: reportStateOf({ search: 'old' }),
  sortOrder: 0,
  createdAt: utcMillis(1),
  updatedAt: utcMillis(1),
};
const filing = testTaxFiling('f-1', { note: 'old' });

/** SQL only the check after a guarded delete sends. */
const DELETE_CHECK = 'AND NOT EXISTS (SELECT 1 FROM recently_deleted WHERE id = ?)';

async function open() {
  const app = await setUp();
  const { db, disk, database } = app;
  await db.transaction([
    goalStatement(goal),
    ...createSavedReportStatements(report, utcMillis(1)),
    taxFilingStatement(filing),
  ]);
  const { result } = renderHook(
    () => ({
      editGoal: useUpdateGoal(),
      removeGoal: useDeleteGoal(),
      undoGoal: useUndoDeleteGoal(),
      editReport: useUpdateSavedReport(),
      removeReport: useDeleteSavedReport(),
      undoReport: useUndoDeleteSavedReport(),
      editFiling: useSaveTaxFiling(),
      unmark: useUnmarkTaxFiling(),
      undoUnmark: useUndoUnmarkTaxFiling(),
      putBack: useRestoreItem(),
    }),
    { wrapper: wrapperFor(database) },
  );
  const texts = async (sql: string) =>
    (await db.query<{ text: string }>(sql)).map((row) => row.text);
  const hooks = () => result.current;
  /** Each kind of row: its edit, delete, Undo, and the text the live row holds ([] when gone). */
  const rows = {
    Goal: {
      edit: (name: string) => hooks().editGoal.mutateAsync({ ...goal, name }),
      remove: () => hooks().removeGoal.mutateAsync({ goalId: goal.id }),
      undo: (itemId: string) => hooks().undoGoal.mutateAsync({ itemId }),
      live: () => texts('SELECT name AS text FROM goals'),
    },
    'Saved Report': {
      edit: (search: string) =>
        hooks().editReport.mutateAsync({ id: report.id, state: reportStateOf({ search }) }),
      remove: () => hooks().removeReport.mutateAsync({ savedReportId: report.id }),
      undo: (itemId: string) => hooks().undoReport.mutateAsync({ itemId }),
      live: async () => (await listSavedReports(db)).map((row) => row.state.filter.search),
    },
    'Tax Filing': {
      edit: (note: string) =>
        hooks().editFiling.mutateAsync({ filing: { ...filing, note }, isNew: false }),
      remove: () => hooks().unmark.mutateAsync({ taxFilingId: filing.id }),
      undo: (itemId: string) => hooks().undoUnmark.mutateAsync({ itemId }),
      live: () => texts('SELECT note AS text FROM tax_filings'),
    },
  };
  /** Pressed while storage refuses writes: the Save Tracker keeps it. */
  const keep = async (press: () => Promise<unknown>) => {
    disk.failing = true;
    await act(async () => {
      await expect(press()).rejects.toThrow('Not saved yet');
    });
    disk.failing = false;
  };
  const deleted = async (press: () => Promise<RowDeleteResult>) => {
    const done = await act(press);
    if (done.kind !== 'deleted') throw new Error('not deleted');
    return done.itemId;
  };
  const putBack = async (itemId: string) => {
    await act(async () => {
      await hooks().putBack.mutateAsync({ itemId });
    });
  };
  const bin = async () => (await listAllBinItems(db)).map((item) => item.id);
  /** Every kept write is tried, and what follows a late one is done. */
  const storageBack = () =>
    act(async () => {
      await database.tracker.flush();
      await new Promise((go) => setTimeout(go, 20));
      expect(database.tracker.getState().unsavedCount).toBe(0);
    });
  const binTexts = () => texts('SELECT rows_json AS text FROM recently_deleted');
  return { ...app, rows, keep, deleted, putBack, bin, binTexts, storageBack };
}

describe.each(['Goal', 'Saved Report', 'Tax Filing'] as const)(
  'a %s deleted while its edit still waited to be saved',
  (kind) => {
    it('comes back edited with Undo', async () => {
      const { rows, keep, deleted } = await open();
      const row = rows[kind];
      await keep(() => row.edit('new'));
      const itemId = await deleted(row.remove);
      expect(await row.live()).toEqual([]);
      await act(() => row.undo(itemId));
      expect(await row.live()).toEqual(['new']);
    });

    it('comes back edited with Put back, also when it was edited twice', async () => {
      const { rows, keep, deleted, putBack } = await open();
      const row = rows[kind];
      await keep(() => row.edit('new'));
      await keep(() => row.edit('newer'));
      await putBack(await deleted(row.remove));
      expect(await row.live()).toEqual(['newer']);
    });

    it('is deleted, and comes back edited, when the delete was kept too', async () => {
      const { rows, keep, bin, putBack, storageBack, lostAtNextStart } = await open();
      const row = rows[kind];
      await keep(() => row.edit('new'));
      await keep(row.remove);
      await storageBack();
      expect(await row.live()).toEqual([]);
      const items = await bin();
      expect(items).toHaveLength(1);
      await putBack(items[0] ?? '');
      expect(await row.live()).toEqual(['new']);
      expect(await lostAtNextStart()).toBe(0);
    });

    it('is deleted before this tab hands over', async () => {
      const { rows, keep, binTexts, handOver, lostAtNextStart } = await open();
      const row = rows[kind];
      await keep(() => row.edit('new'));
      await keep(row.remove);
      await act(() => handOver());
      expect(await row.live()).toEqual([]);
      expect(await binTexts()).toEqual([expect.stringContaining('"new"')]);
      expect(await lostAtNextStart()).toBe(0);
    });

    it('is deleted as before when no edit waits', async () => {
      const { rows, deleted, database } = await open();
      const row = rows[kind];
      const write = vi.spyOn(database.tracker, 'write');
      const itemId = await deleted(row.remove);
      expect(write).toHaveBeenCalledOnce();
      expect(await row.live()).toEqual([]);
      await act(() => row.undo(itemId));
      expect(await row.live()).toEqual(['old']);
    });

    it('is deleted once, as before, when only the delete was kept', async () => {
      const { rows, keep, bin, database, storageBack } = await open();
      const row = rows[kind];
      const write = vi.spyOn(database.tracker, 'write');
      await keep(row.remove);
      await storageBack();
      expect(write).toHaveBeenCalledOnce();
      expect(await row.live()).toEqual([]);
      expect(await bin()).toHaveLength(1);
    });

    it.each([2, 3])('is deleted once when Delete was pressed %i times', async (times) => {
      const { rows, keep, binTexts, database, storageBack, lostAtNextStart } = await open();
      const row = rows[kind];
      const write = vi.spyOn(database.tracker, 'write');
      await keep(() => row.edit('new'));
      for (let press = 0; press < times; press += 1) await keep(row.remove);
      // The edit and each press: a late step that wrote again here would never stop.
      await act(() => new Promise((go) => setTimeout(go, 50)));
      expect(write).toHaveBeenCalledTimes(1 + times);
      expect(database.tracker.getState().unsavedCount).toBe(2);
      await storageBack();
      expect(await row.live()).toEqual([]);
      expect(await binTexts()).toEqual([expect.stringContaining('"new"')]);
      expect(await lostAtNextStart()).toBe(0);
    });

    it('is deleted once when Delete is pressed again while the first is written', async () => {
      const { rows, keep, binTexts, disk, database, lostAtNextStart } = await open();
      const row = rows[kind];
      await keep(() => row.edit('new'));
      const held: (() => void)[] = [];
      disk.held = held;
      await act(async () => {
        const first = row.remove();
        await vi.waitFor(() => {
          expect(held).toHaveLength(1);
        });
        // The edit is stored; the first delete is now being written.
        held[0]?.();
        await vi.waitFor(() => {
          expect(held).toHaveLength(2);
        });
        const write = vi.spyOn(database.tracker, 'write');
        const second = row.remove();
        await vi.waitFor(() => {
          expect(write).toHaveBeenCalledOnce();
        });
        disk.held = null;
        held[1]?.();
        await Promise.all([first, second]);
      });
      expect(await row.live()).toEqual([]);
      expect(await binTexts()).toEqual([expect.stringContaining('"new"')]);
      expect(database.tracker.getState().unsavedCount).toBe(0);
      expect(await lostAtNextStart()).toBe(0);
    });

    it('keeps the edit when Delete is pressed again and both writes fail', async () => {
      const { rows, keep, binTexts, db, disk, database, storageBack } = await open();
      const row = rows[kind];
      await keep(() => row.edit('new'));
      const held: (() => void)[] = [];
      disk.held = held;
      await act(async () => {
        const write = vi.spyOn(database.tracker, 'write');
        const first = expect(row.remove()).rejects.toThrow('Not saved yet');
        await vi.waitFor(() => {
          expect(held).toHaveLength(1);
        });
        const second = row.remove().catch(() => undefined);
        await vi.waitFor(() => {
          expect(write).toHaveBeenCalledTimes(2);
        });
        disk.held = null;
        const transaction = db.transaction.bind(db);
        db.transaction = () => Promise.reject(new Error('disk busy'));
        held[0]?.();
        await Promise.all([first, second]);
        db.transaction = transaction;
      });
      await storageBack();
      expect(await row.live()).toEqual([]);
      expect(await binTexts()).toEqual([expect.stringContaining('"new"')]);
    });

    it('is deleted in the end when storage fails again at the second plan', async () => {
      const { rows, keep, binTexts, disk, database, storageBack } = await open();
      const row = rows[kind];
      await keep(() => row.edit('new'));
      await keep(row.remove);
      const { client } = database;
      const query = client.query.bind(client);
      client.query = (sql, params) => {
        if (sql.includes(DELETE_CHECK)) disk.failing = true;
        return query(sql, params);
      };
      await act(async () => {
        await database.tracker.flush();
        await new Promise((go) => setTimeout(go, 20));
      });
      client.query = query;
      expect(database.tracker.getState().unsavedCount).toBe(1);
      expect(await row.live()).toEqual(['new']);
      disk.failing = false;
      await storageBack();
      expect(await row.live()).toEqual([]);
      expect(await binTexts()).toEqual([expect.stringContaining('"new"')]);
    });

    it('stays when it was put back before the kept delete is tried again', async () => {
      const { rows, putBack, bin, db, storageBack } = await open();
      const row = rows[kind];
      const transaction = db.transaction.bind(db);
      // Stored, but the answer is lost.
      db.transaction = async (statements) => {
        await transaction(statements);
        throw new Error('no answer');
      };
      await act(async () => {
        await expect(row.remove()).rejects.toThrow('Not saved yet');
      });
      expect(await row.live()).toEqual([]);
      db.transaction = transaction;
      await putBack((await bin())[0] ?? '');
      await storageBack();
      expect(await row.live()).toEqual(['old']);
    });

    it('is told at the next start when the second plan cannot be read at a handover', async () => {
      const { rows, keep, database, handOver, lostAtNextStart } = await open();
      const row = rows[kind];
      await keep(() => row.edit('new'));
      await keep(row.remove);
      failReads(database.client, 'SELECT * FROM', Infinity);
      await act(() => handOver());
      expect(await row.live()).toEqual(['new']);
      expect(await lostAtNextStart()).toBe(1);
    });
  },
);

it('a Goal that changes before each try stays, and the person hears of it', async () => {
  const { rows, bin, db, lostAtNextStart } = await open();
  const transaction = db.transaction.bind(db);
  db.transaction = (statements) =>
    transaction([{ sql: "UPDATE goals SET name = name || '!'" }, ...statements]);
  await act(async () => {
    await expect(rows.Goal.remove()).rejects.toThrow('Not deleted');
  });
  expect(await rows.Goal.live()).toEqual(['old!!']);
  expect(await bin()).toEqual([]);
  expect(await lostAtNextStart()).toBe(0);
});
