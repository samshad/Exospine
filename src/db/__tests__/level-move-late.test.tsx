/** A level move sent twice, renamed while it waits, or held back every time (#738). */
import { type SavedReportId, utcMillis } from '@/domain';
import { act } from '@testing-library/react';
import { expect, it } from 'vitest';

import type { Statement } from '../client/db-client';
import { MAX_PLANS } from '../hooks/plan-if-not-landed';
import { updateCategoryStatements } from '../repositories/categories-repository';
import { updateBinItemStatement } from '../repositories/recently-deleted-statements';
import { updateSavedReportStateStatement } from '../repositories/saved-reports-repository';
import { binEntry, binned } from '../testing/bin-fixture';
import { reportStateOf, seedReportsWith } from '../testing/saved-report-fixture';
import { BANK, FEES, SALES } from './kind-switch-setup';
import { FOOD, HOME, openLevelMove } from './level-move-race-setup';

const LATER = utcMillis(Date.now() + 60_000);
const PAIR = { categoryId: FEES.id, subcategoryId: BANK.id };
type App = Awaited<ReturnType<typeof openLevelMove>>;

/** With an Entry, a deleted Entry and a Saved Report on "Bank". */
async function open() {
  const app = await openLevelMove();
  await seedReportsWith(app.works, { categoryIds: [FEES.id], subcategoryIds: [BANK.id] });
  await binned(app.database, binEntry('old', PAIR));
  return app;
}

it('sent twice, changes nothing the second time', async () => {
  const app = await open();
  const start = await app.rows();
  await app.move(FOOD.id);
  const once = await app.rows();
  expect(once).not.toEqual(start);
  await app.works(app.sent.at(-1) ?? []);
  expect(await app.rows()).toEqual(once);
});

const RENAMED = { ...BANK, name: 'Bank fees', parentId: FOOD.id };
it.each<[string, (app: App) => Promise<readonly Statement[]>]>([
  ['a new name', () => Promise.resolve(updateCategoryStatements(RENAMED, LATER))],
  [
    'an edit of a Recently Deleted item',
    async (app) => {
      const item = await app.binItem('entry');
      return [updateBinItemStatement({ ...item, title: 'Newer' }, LATER)];
    },
  ],
  [
    'an edit of a Saved Report',
    async (app) => {
      const [row] = await app.storage.query<{ id: string }>('SELECT id FROM saved_reports');
      const state = reportStateOf({ search: 'cheque', categoryIds: [FOOD.id] });
      return [updateSavedReportStateStatement(row?.id as SavedReportId, state, LATER)];
    },
  ],
  [
    'an edit of an Entry',
    () =>
      Promise.resolve([
        {
          sql: "UPDATE entries SET category_id = 'home', subcategory_id = NULL, updated_at = ?",
          params: [LATER],
        },
      ]),
  ],
])('sent again after its answer was lost, does not take %s away', async (_name, newer) => {
  const app = await open();
  app.disk.write = async (...write) => {
    await app.works(...write);
    throw new Error('answer lost');
  };
  await expect(app.move(FOOD.id)).rejects.toThrow('Not saved yet');
  expect(await app.place()).toMatchObject({ parent_id: FOOD.id });
  await app.works(await newer(app));
  const rows = await app.rows();
  app.disk.write = app.works;
  const tries = app.sent.length;
  await app.storageBack();
  expect(app.sent.length).toBe(tries + 1);
  expect(await app.rows()).toEqual(rows);
  expect(app.onLate).not.toHaveBeenCalled();
});

it('held back after a rename, is planned again with the new name', async () => {
  const app = await open();
  app.disk.write = () => Promise.reject(new Error('disk full'));
  await expect(app.move(FOOD.id)).rejects.toThrow('Not saved yet');
  await expect(app.save({ ...BANK, name: 'Bank fees', colour: 3 })).rejects.toThrow();
  app.disk.write = app.works;
  await app.works(updateCategoryStatements({ ...HOME, name: 'House' }, LATER));
  await app.storageBack();
  expect(await app.storage.query("SELECT * FROM categories WHERE id = 'bank'")).toMatchObject([
    { parent_id: FOOD.id, name: 'Bank fees', colour: 3 },
  ]);
  expect(await app.brokenPairs()).toEqual([]);
  expect(app.onLate).not.toHaveBeenCalled();
});

it('takes no Kind that the person did not see', async () => {
  const app = await open();
  app.beforeNextWrite(() =>
    Promise.resolve(updateCategoryStatements({ ...FOOD, kind: SALES.kind }, LATER)),
  );
  await act(() => expect(app.move(FOOD.id)).rejects.toThrow('Not saved.'));
  expect(await app.place()).toEqual({ parent_id: FEES.id, kind: 'expense' });
});

it.each([['waited for'], ['late']])(
  'held back five times and %s, is told as not saved and writes nothing',
  async (when) => {
    const app = await open();
    const before = await app.rows();
    if (when === 'late') {
      app.disk.write = () => Promise.reject(new Error('disk full'));
      await expect(app.move(FOOD.id)).rejects.toThrow('Not saved yet');
    }
    let tries = 0;
    app.disk.write = async (...write) => {
      tries += 1;
      await app.works([
        {
          sql: 'UPDATE categories SET updated_at = updated_at + 1 WHERE id = ?',
          params: [HOME.id],
        },
      ]);
      await app.works(...write);
    };
    if (when === 'late') {
      await app.storageBack();
      expect(app.onLate.mock.calls).toMatchObject([
        [{ kind: 'failed', category: { id: BANK.id } }],
      ]);
    } else {
      await expect(app.move(FOOD.id)).rejects.toThrow('Not saved.');
      expect(app.onLate).not.toHaveBeenCalled();
    }
    expect(tries).toBe(MAX_PLANS);
    await app.works([
      {
        sql: 'UPDATE categories SET updated_at = updated_at - ? WHERE id = ?',
        params: [MAX_PLANS, HOME.id],
      },
    ]);
    expect(await app.rows()).toEqual(before);
  },
);
