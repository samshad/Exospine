import { saveKeys, type Statement } from '@/db';
import { useDeleteSavedReport, useSavedReports, useUndoDeleteSavedReport } from '@/db/reports';
import { createSavedReportStatements } from '@/db/repositories/saved-reports-repository';
import { openBinDatabase } from '@/db/testing/bin-fixture';
import { wrapperFor } from '@/db/testing';
import {
  CUSTOM_REPORT_STATE_VERSION,
  type CustomReportState,
  customReportStateJson,
  DEFAULT_VIEW_SETTINGS,
  EMPTY_REPORT_FILTER,
  type SavedReport,
  type SavedReportId,
  utcMillis,
} from '@/domain';
import { act, renderHook, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { itemRow, NOW, renderBin } from './helpers/bin-app';
import { deleteSavedReportStatements } from '@/db/repositories/saved-report-delete-repository';
import { startClock } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const state: CustomReportState = {
  version: CUSTOM_REPORT_STATE_VERSION,
  filter: EMPTY_REPORT_FILTER,
  view: DEFAULT_VIEW_SETTINGS,
};
const report = (id: string, name: string, sortOrder = 0): SavedReport => ({
  id: id as SavedReportId,
  name,
  state,
  sortOrder,
  createdAt: utcMillis(1),
  updatedAt: utcMillis(1),
});
const target = (name: string, sortOrder = 3) =>
  ({ type: 'saved-report', report: report('r1', name, sortOrder) }) as const;
const DELETED = [{ group: 'g', at: NOW - 1000, targets: [target('Q4 Clinic Expenses')] }];
const live = (id: string, name: string): Statement[] =>
  createSavedReportStatements(report(id, name), utcMillis(10));
const filler = (count: number): Statement => ({
  sql: `WITH RECURSIVE n(i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM n WHERE i + 1 < ?)
    INSERT INTO saved_reports SELECT 'f' || i, 'Filler ' || i, ?, i, 1, 1 FROM n`,
  params: [count, customReportStateJson(state)],
});
const IDS = 'SELECT id, name, sort_order FROM saved_reports ORDER BY id';

describe('Recently Deleted: a deleted Saved Report (stories 114 to 116)', () => {
  it('shows the Saved Report badge and restores it at its stored place', async () => {
    const { user, rows } = renderBin(DELETED);
    const row = await itemRow('Q4 Clinic Expenses');
    expect(within(row).getByText('Saved Report')).toBeVisible();

    await user.click(within(row).getByRole('button', { name: 'Restore' }));

    expect(await screen.findByText('Saved Report restored')).toBeVisible();
    await waitFor(async () => {
      expect(await rows('SELECT id FROM recently_deleted')).toEqual([]);
    });
    expect(await rows(IDS)).toEqual([{ id: 'r1', name: 'Q4 Clinic Expenses', sort_order: 3 }]);
  });

  it('refuses a restore when another report has the name, and keeps it in the bin (story 115)', async () => {
    const { user, rows } = renderBin(DELETED, live('n1', ' q4 clinic expenses '));
    await user.click(
      within(await itemRow('Q4 Clinic Expenses')).getByRole('button', { name: 'Restore' }),
    );

    const dialog = await screen.findByRole('dialog', { name: 'Name already in use' });
    expect(
      within(dialog).getByText('Rename the existing saved report first, then restore this one.'),
    ).toBeVisible();
    expect(await rows('SELECT id FROM recently_deleted')).toEqual([{ id: 'g:r1' }]);
  });

  it('refuses a restore at 200 reports with the limit text (story 116, D31)', async () => {
    const { user, rows } = renderBin(DELETED, [filler(200)]);
    await user.click(
      within(await itemRow('Q4 Clinic Expenses')).getByRole('button', { name: 'Restore' }),
    );

    const dialog = await screen.findByRole('dialog', { name: 'Cannot restore saved report' });
    expect(
      within(dialog).getByText(
        'Limit of 200 saved reports reached. Delete a saved report you no longer need, then try again.',
      ),
    ).toBeVisible();
    expect(await rows('SELECT id FROM recently_deleted')).toEqual([{ id: 'g:r1' }]);
  });

  it('keeps a long unbroken name inside the row, cut with an ellipsis (lesson 3)', async () => {
    const long = 'Q'.repeat(120);
    renderBin([{ group: 'g', at: NOW - 1000, targets: [target(long)] }]);
    const row = await itemRow(long);
    expect(within(row).getByText(long).className).toContain('truncate');
  });
});

describe('Saved Report Undo and the hub list (rule 4, B1, B6)', () => {
  it('Delete returns the bin item id, the list drops it, and Undo brings it back with no reload', async () => {
    const database = await openBinDatabase();
    expect(
      await database.tracker.write(
        saveKeys.preference('seed-a'),
        createSavedReportStatements(report('a', 'A'), utcMillis(10)),
      ),
    ).toMatchObject({ saved: true });
    const { result } = renderHook(
      () => ({
        list: useSavedReports(),
        del: useDeleteSavedReport(),
        undo: useUndoDeleteSavedReport(),
      }),
      { wrapper: wrapperFor(database) },
    );
    await waitFor(() => {
      expect(result.current.list.data?.map((r) => r.id)).toEqual(['a']);
    });

    const outcome = await act(() =>
      result.current.del.mutateAsync({ savedReportId: 'a' as SavedReportId }),
    );
    expect(outcome).toEqual({ kind: 'deleted', itemId: expect.stringMatching(/:a$/) as string });
    await waitFor(() => {
      expect(result.current.list.data).toEqual([]);
    });

    if (outcome.kind !== 'deleted') throw new Error('not deleted');
    await act(() => result.current.undo.mutateAsync({ itemId: outcome.itemId }));
    await waitFor(() => {
      expect(result.current.list.data?.map((r) => r.id)).toEqual(['a']);
    });
  });

  it('Undo refuses while the name is taken, and refreshes the list when it works', async () => {
    const database = await openBinDatabase();
    const a = report('a', 'A');
    expect(
      await database.tracker.write(
        saveKeys.preference('seed-a'),
        createSavedReportStatements(a, utcMillis(10)),
      ),
    ).toMatchObject({ saved: true });
    expect(
      await database.tracker.write(
        saveKeys.preference('del-a'),
        deleteSavedReportStatements({ ...a, sortOrder: 0 }, utcMillis(20), 'g1'),
      ),
    ).toMatchObject({ saved: true });
    expect(
      await database.tracker.write(saveKeys.preference('seed-a2'), live('a2', 'a')),
    ).toMatchObject({ saved: true });
    const { result } = renderHook(
      () => ({ list: useSavedReports(), undo: useUndoDeleteSavedReport() }),
      { wrapper: wrapperFor(database) },
    );
    await waitFor(() => {
      expect(result.current.list.data?.map((r) => r.id)).toEqual(['a2']);
    });

    await expect(act(() => result.current.undo.mutateAsync({ itemId: 'g1:a' }))).rejects.toThrow();
    expect(await database.client.query('SELECT id FROM recently_deleted')).toEqual([
      { id: 'g1:a' },
    ]);

    expect(
      await database.tracker.write(saveKeys.preference('del-a2'), [
        { sql: "DELETE FROM saved_reports WHERE id = 'a2'", params: [] },
      ]),
    ).toMatchObject({ saved: true });
    await act(() => result.current.undo.mutateAsync({ itemId: 'g1:a' }));
    await waitFor(() => {
      expect(result.current.list.data?.map((r) => r.id)).toEqual(['a']);
    });
  });
});
