/** Conditions of a level move that no other test turns red without: found by switching each off (#738). */
import { type CategoryId, planLevelMove, utcMillis } from '@/domain';
import { act } from '@testing-library/react';
import { expect, it } from 'vitest';

import { updateCategoryStatements } from '../repositories/categories-repository';
import {
  getDevicePreference,
  setDevicePreferenceStatement,
} from '../repositories/device-preferences-repository';
import { reportStateOf } from '../testing/saved-report-fixture';
import { BANK, FEES, filing } from './kind-switch-setup';
import { FOOD, HOME, openLevelMove } from './level-move-race-setup';

const LATER = utcMillis(Date.now() + 60_000);
const ON_BANK = { categoryIds: [FEES.id], subcategoryIds: [BANK.id] };
const remembered = (search: string) =>
  setDevicePreferenceStatement(
    'customReportLast',
    JSON.stringify(reportStateOf({ ...ON_BANK, search })),
  );
const planTo = (id: CategoryId) => {
  const plan = planLevelMove({ categoryId: id, parentId: FOOD.id }, [FEES, BANK, HOME, FOOD]);
  if (!plan.ok) throw new Error(plan.error);
  return plan.value;
};

it('a Custom Report changed in between is kept, and follows the move', async () => {
  const app = await openLevelMove(remembered('old'));
  app.beforeNextWrite(() => Promise.resolve([remembered('cheque')]));
  await app.move(FOOD.id);
  const report = await getDevicePreference(app.storage, 'customReportLast');
  expect(report).toContain('cheque');
  expect(report).toContain('food');
  expect(report).not.toContain('fees');
});

it('an order that names the moved Category itself does not stop its new name', async () => {
  const app = await openLevelMove();
  const move = planTo(BANK.id);
  const order = ['none' as CategoryId, BANK.id];
  await act(() =>
    app.save({ ...move.category, name: 'Bank fees' }, { move, subcategoryOrder: order }),
  );
  expect(await app.storage.query("SELECT * FROM categories WHERE id = 'bank'")).toMatchObject([
    { parent_id: 'food', name: 'Bank fees' },
  ]);
});

it('planned again before a waiting Kind switch is refused, a move does not take its name', async () => {
  const app = await openLevelMove();
  const move = planTo(HOME.id);
  await app.works([{ sql: "UPDATE entries SET category_id = 'home', subcategory_id = NULL" }]);
  await app.keep(move.category, { move });
  await app.keep({ ...HOME, name: 'Never saved', kind: 'income' });
  await app.works([filing(), ...updateCategoryStatements({ ...FEES, name: 'Costs' }, LATER)]);
  // The switch reads the filed returns only after the move was written.
  const moved = new Promise<void>((done) => {
    app.disk.write = async (...write) => {
      await app.works(...write);
      if ((await app.place(HOME.id))?.parent_id === FOOD.id) done();
    };
  });
  const query = app.database.client.query.bind(app.database.client);
  app.database.client.query = async (sql, ...rest) => {
    if (sql.includes('tax_filings')) await moved;
    return query(sql, ...rest);
  };
  await app.storageBack();
  expect(await app.storage.query("SELECT * FROM categories WHERE id = 'home'")).toMatchObject([
    { parent_id: 'food', kind: 'expense', name: 'Home' },
  ]);
  expect(app.onLate).toHaveBeenCalledOnce();
});
