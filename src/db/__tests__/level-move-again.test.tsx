/** A level move pressed again, handed over, or beside a merge or a refused save (#738). */
import { type Category, type CategoryId, planLevelMove, utcMillis } from '@/domain';
import { UncheckedSaveError } from '@/shared/lib/retrying-save';
import { act } from '@testing-library/react';
import { expect, it } from 'vitest';

import { updateCategoryStatements } from '../repositories/categories-repository';
import { mergeCategoryStatements } from '../repositories/category-merge-statements';
import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { BANK, FEES, filing, SALES, toIncome } from './kind-switch-setup';
import { FOOD, HOME, openLevelMove } from './level-move-race-setup';

const LATER = utcMillis(Date.now() + 60_000);
type App = Awaited<ReturnType<typeof openLevelMove>>;

/** The move of "Bank" as a screen plans it that still shows it under "Fees". */
const fromOldScreen = (to: Category, over: Partial<Category> = {}) => {
  const plan = planLevelMove({ categoryId: BANK.id, parentId: to.id }, [FEES, BANK, to]);
  if (!plan.ok) throw new Error(plan.error);
  return [{ ...plan.value.category, ...over }, { move: plan.value }] as const;
};
const merge = async (app: App, source: Category, target: Category) => {
  const planned = await mergeCategoryStatements(app.storage, source, target, LATER);
  if (!planned.ok) throw new Error(planned.error);
  return planned.value;
};
/** "Bank" as stored; every pair and level is sound. */
const bank = async (app: App) => {
  expect(await app.brokenTree()).toEqual([]);
  expect(await app.brokenPairs()).toEqual([]);
  const [row] = await app.storage.query(
    "SELECT parent_id, kind, name FROM categories WHERE id = 'bank'",
  );
  return row;
};
const taken = categorySeed([
  testCategory({ id: 'other' as CategoryId, name: 'Bank fees', parentId: FOOD.id }),
]);

it('pressed twice, the second press saves its name and nothing else', async () => {
  const app = await openLevelMove();
  await app.keep(...fromOldScreen(FOOD));
  await app.keep(...fromOldScreen(FOOD, { name: 'Bank fees' }));
  await app.storageBack();
  expect(await bank(app)).toEqual({ parent_id: 'food', kind: 'expense', name: 'Bank fees' });
  await act(() => app.save(...fromOldScreen(FOOD, { name: 'Charges' })));
  expect(app.sent.at(-1)).toHaveLength(1);
  expect(await bank(app)).toEqual({ parent_id: 'food', kind: 'expense', name: 'Charges' });
  expect(app.onLate).not.toHaveBeenCalled();
});

it('a second move after a kept one: the second one counts, and nothing is said', async () => {
  const app = await openLevelMove();
  await app.keep(...fromOldScreen(FOOD));
  await app.keep(...fromOldScreen(HOME));
  await app.storageBack();
  expect(await bank(app)).toMatchObject({ parent_id: 'home' });
  expect(app.onLate).not.toHaveBeenCalled();
});

it('"Use here" in another tab waits until a held-back move is planned again and written', async () => {
  const app = await openLevelMove();
  await app.keep(...fromOldScreen(FOOD));
  await app.works(updateCategoryStatements({ ...HOME, name: 'House' }, LATER));
  await act(() => app.database.tracker.finish());
  expect(await bank(app)).toMatchObject({ parent_id: 'food' });
  expect(app.onLate).not.toHaveBeenCalled();
});

it('"Use here" in another tab waits for a check that refuses the move', async () => {
  const app = await openLevelMove();
  await app.keep(...fromOldScreen(SALES));
  await app.works([filing()]);
  await act(() => app.database.tracker.finish());
  expect(await bank(app)).toMatchObject({ parent_id: 'fees', kind: 'expense' });
  expect(app.onLate.mock.calls.map(([late]) => late.kind)).toEqual(['refused']);
});

it('merged after a kept move was written: it stays gone, and nothing is said', async () => {
  const rent = testCategory({ id: 'rent' as CategoryId, name: 'Rent', parentId: HOME.id });
  const app = await openLevelMove(...categorySeed([rent]));
  await app.keep(...fromOldScreen(FOOD));
  app.disk.write = async (...write) => {
    app.disk.write = app.works;
    await app.works(...write);
    await app.works(await merge(app, { ...BANK, parentId: FOOD.id }, rent));
  };
  await app.storageBack();
  expect(await bank(app)).toBeUndefined();
  expect(app.onLate).not.toHaveBeenCalled();
});

it('its old main Category merged while the move is held back: it is moved all the same', async () => {
  const app = await openLevelMove();
  await app.keep(...fromOldScreen(FOOD));
  app.beforeNextWrite(() => merge(app, FEES, HOME));
  await app.storageBack();
  expect(await bank(app)).toMatchObject({ parent_id: 'food' });
  expect(app.onLate).not.toHaveBeenCalled();
});

it('a written move that can not be checked is told as not checked', async () => {
  const app = await openLevelMove();
  const query = app.database.client.query.bind(app.database.client);
  app.disk.write = async (...write) => {
    await app.works(...write);
    app.database.client.query = () => Promise.reject(new Error('unreadable'));
  };
  await act(() =>
    expect(app.save(...fromOldScreen(FOOD))).rejects.toBeInstanceOf(UncheckedSaveError),
  );
  app.database.client.query = query;
  expect(await bank(app)).toMatchObject({ parent_id: 'food' });
});

it('waited for, and its new name is taken meanwhile in the new group: not saved', async () => {
  const app = await openLevelMove();
  app.beforeNextWrite(() => Promise.resolve(taken));
  await act(() =>
    expect(app.save(...fromOldScreen(FOOD, { name: 'Bank fees' }))).rejects.toThrow('Not saved.'),
  );
  expect(await bank(app)).toEqual({ parent_id: 'fees', kind: 'expense', name: 'Bank' });
});

it('kept, and its new name is taken meanwhile in the new group: told as not saved', async () => {
  const app = await openLevelMove();
  await app.keep(...fromOldScreen(FOOD, { name: 'Bank fees' }));
  await app.works(taken);
  await app.storageBack();
  expect(await bank(app)).toEqual({ parent_id: 'fees', kind: 'expense', name: 'Bank' });
  expect(app.onLate.mock.calls.map(([late]) => late.kind)).toEqual(['failed']);
});

const REFUSED = { name: 'Never saved', icon: 'x', colour: 5 };

it('the name of a refused Kind switch is not saved with a move that waits', async () => {
  const app = await openLevelMove(filing());
  const plan = planLevelMove({ categoryId: HOME.id, parentId: FOOD.id }, [HOME, FOOD]);
  if (!plan.ok) throw new Error(plan.error);
  await app.works([{ sql: "UPDATE entries SET category_id = 'home', subcategory_id = NULL" }]);
  await app.keep(plan.value.category, { move: plan.value });
  const refused = await act(() => app.save({ ...HOME, ...REFUSED, kind: 'income' }));
  expect(refused.kind).toBe('refused');
  await app.works(updateCategoryStatements({ ...FEES, name: 'Costs' }, LATER));
  await app.storageBack();
  expect(await app.storage.query("SELECT * FROM categories WHERE id = 'home'")).toMatchObject([
    { parent_id: 'food', name: 'Home', icon: null, colour: null },
  ]);
});

it('the name of a Kind switch that still waits, and is refused later, is not saved with the move', async () => {
  const app = await openLevelMove();
  const plan = planLevelMove({ categoryId: HOME.id, parentId: FOOD.id }, [HOME, FOOD]);
  if (!plan.ok) throw new Error(plan.error);
  await app.works([{ sql: "UPDATE entries SET category_id = 'home', subcategory_id = NULL" }]);
  await app.keep(plan.value.category, { move: plan.value });
  await app.keep({ ...HOME, ...REFUSED, kind: 'income' });
  await app.works([filing(), ...updateCategoryStatements({ ...FEES, name: 'Costs' }, LATER)]);
  await app.storageBack();
  expect(await app.storage.query("SELECT * FROM categories WHERE id = 'home'")).toMatchObject([
    { parent_id: 'food', kind: 'expense', name: 'Home', icon: null, colour: null },
  ]);
  expect(app.onLate.mock.calls.map(([late]) => late.kind)).toEqual(['refused']);
});

it('the name of a move that failed is not saved with an earlier move that waits', async () => {
  const app = await openLevelMove();
  await app.keep(...fromOldScreen(FOOD));
  await app.works([{ sql: "DELETE FROM categories WHERE id = 'home'" }]);
  await act(() => expect(app.save(...fromOldScreen(HOME, REFUSED))).rejects.toThrow('Not saved.'));
  await app.storageBack();
  expect(await bank(app)).toEqual({ parent_id: 'food', kind: 'expense', name: 'Bank' });
  expect(app.onLate).not.toHaveBeenCalled();
});

it('a refused switch does not silence an earlier Kind switch that waits', async () => {
  const app = await openLevelMove();
  await app.keep(toIncome({ name: 'Consulting' }));
  await app.works([filing()]);
  const refused = await act(() => app.save(toIncome(REFUSED)));
  expect(refused.kind).toBe('refused');
  await app.storageBack();
  expect(await app.kindOf(FEES.id)).toBe('expense');
  expect(app.onLate.mock.calls.map(([late]) => late.kind)).toEqual(['refused']);
});
