/** A save that does not change the Kind does not write it: not of the row, not of its Subcategories (#738). */
import { type Category, type CategoryId, planLevelMove } from '@/domain';
import { expect, it } from 'vitest';

import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { BANK, FEES, SALES, toIncome } from './kind-switch-setup';
import { FOOD, openLevelMove } from './level-move-race-setup';

type App = Awaited<ReturnType<typeof openLevelMove>>;

const stored = async (app: App, id: CategoryId) =>
  (await app.storage.query('SELECT parent_id, kind, name FROM categories WHERE id = ?', [id]))[0];
const keepMove = async (
  app: App,
  [category, main]: readonly [Category, Category | null],
  kind = main?.kind ?? category.kind,
) => {
  const all = [FEES, BANK, SALES, FOOD];
  const plan = planLevelMove({ categoryId: category.id, parentId: main?.id ?? null }, all);
  if (!plan.ok) throw new Error(plan.error);
  await app.keep({ ...plan.value.category, kind }, { move: plan.value });
};

it('moved under a main Category of the other Kind, then renamed from the old screen', async () => {
  const app = await openLevelMove();
  await keepMove(app, [BANK, SALES]);
  await app.keep({ ...BANK, name: 'Bank fees' });
  await app.storageBack();
  expect(await stored(app, BANK.id)).toEqual({
    parent_id: 'sales',
    kind: 'income',
    name: 'Bank fees',
  });
  expect(await app.brokenTree()).toEqual([]);
});

it('made a main Category of the other Kind, then renamed from the old screen', async () => {
  const app = await openLevelMove();
  await keepMove(app, [BANK, null], 'income');
  await app.keep({ ...BANK, name: 'Bank fees' });
  await app.storageBack();
  expect(await stored(app, BANK.id)).toEqual({
    parent_id: null,
    kind: 'income',
    name: 'Bank fees',
  });
});

it('a main Category renamed from the old screen leaves the Kind of its Subcategories', async () => {
  const app = await openLevelMove();
  await app.works([
    { sql: "UPDATE categories SET kind = 'income' WHERE id IN ('fees', 'bank')", params: [] },
  ]);
  await app.save({ ...FEES, name: 'Costs' });
  expect(await stored(app, FEES.id)).toEqual({ parent_id: null, kind: 'income', name: 'Costs' });
  expect(await app.kindOf(BANK.id)).toBe('income');
});

it('a Kind switch that waits, then a new name typed in the same form: both are saved', async () => {
  const app = await openLevelMove();
  await app.keep(toIncome());
  await app.keep(toIncome({ name: 'Consulting' }));
  await app.storageBack();
  expect(await stored(app, FEES.id)).toMatchObject({ kind: 'income', name: 'Consulting' });
  expect(await app.kindOf(BANK.id)).toBe('income');
});

it('a Kind switch written with its answer lost stays after a rename from the screen that shows it', async () => {
  const app = await openLevelMove();
  app.disk.write = async (...write) => {
    await app.works(...write);
    throw new Error('answer lost');
  };
  await expect(app.save(toIncome())).rejects.toThrow('Not saved yet');
  await app.keep(toIncome({ name: 'Consulting' }), { switchesKind: false });
  await app.storageBack();
  expect(await stored(app, FEES.id)).toMatchObject({ kind: 'income', name: 'Consulting' });
  expect(await app.kindOf(BANK.id)).toBe('income');
});

it('a Subcategory saved with a Kind switch of its main Category follows it', async () => {
  const rent = testCategory({ id: 'rent' as CategoryId, name: 'Rent', parentId: FEES.id });
  const app = await openLevelMove(...categorySeed([rent]));
  await app.save(toIncome());
  expect(await app.kindOf(rent.id)).toBe('income');
});
