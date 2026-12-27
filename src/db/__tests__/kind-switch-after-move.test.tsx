/** A Kind switch beside a level move that waits: of the same Category, or of its new main one (#738). */
import { type Category, type CategoryId, planLevelMove, utcMillis } from '@/domain';
import { act } from '@testing-library/react';
import { expect, it } from 'vitest';

import type { Statement } from '../client/db-client';
import { updateCategoryStatements } from '../repositories/categories-repository';
import { BANK, FEES, filing, SALES } from './kind-switch-setup';
import { FOOD, HOME, openLevelMove } from './level-move-race-setup';

const LATER = utcMillis(Date.now() + 60_000);
type App = Awaited<ReturnType<typeof openLevelMove>>;

/** The move as a screen plans it that shows the Categories as they were at the start. */
const moved = (category: Category, to: Category) => {
  const plan = planLevelMove({ categoryId: category.id, parentId: to.id }, [FEES, BANK, HOME, to]);
  if (!plan.ok) throw new Error(plan.error);
  return [plan.value.category, { move: plan.value }] as const;
};
const HOUSE: Category = { ...HOME, name: 'House', icon: 'x', colour: 5, kind: 'income' };
const row = async (app: App, id: CategoryId = HOME.id) => {
  expect(await app.brokenTree()).toEqual([]);
  expect(await app.brokenPairs()).toEqual([]);
  const [found] = await app.storage.query(
    'SELECT parent_id, kind, name, icon FROM categories WHERE id = ?',
    [id],
  );
  return found;
};
const told = (app: App) => app.onLate.mock.calls.map(([late]) => [late.kind, late.category.name]);
/** Any other change of a Category holds a waiting move back, so it is planned again. */
const holdBack: readonly Statement[] = updateCategoryStatements({ ...FEES, name: 'Costs' }, LATER);
/**
 * The first check fails once, so what waits behind it is written before it is tried again. The
 * second read is the check of that later write: it gets its answer after `secondAfter`.
 */
const failFirstCheck = (app: App, secondAfter: Promise<void> = Promise.resolve()) => {
  const query = app.database.client.query.bind(app.database.client);
  let reads = 0;
  app.database.client.query = async (...read) => {
    reads += 1;
    if (reads === 1) throw new Error('unreadable');
    if (reads === 2) await secondAfter;
    return query(...read);
  };
};

it.each([
  ['of the other Kind', FOOD, 'expense'],
  ['of the Kind it is switched to', SALES, 'income'],
])(
  'moved first under a main Category %s: the move stays, the switch is told as not saved',
  async (_name, main, kind) => {
    const app = await openLevelMove();
    await app.keep(...moved(HOME, main));
    await app.keep(HOUSE);
    await app.storageBack();
    expect(await row(app)).toEqual({ parent_id: main.id, kind, name: 'Home', icon: null });
    expect(told(app)).toEqual([['failed', 'House']]);
  },
);

it('waited for, and moved before it is planned or written: nothing of it is saved', async () => {
  const planned = await openLevelMove();
  await planned.move(FOOD.id, HOME.id);
  const written = await openLevelMove();
  written.beforeNextWrite(() =>
    Promise.resolve([
      { sql: "UPDATE categories SET parent_id = 'food', updated_at = 9 WHERE id = 'home'" },
    ]),
  );
  for (const app of [planned, written]) {
    await act(() => expect(app.save(HOUSE)).rejects.toThrow('Not saved.'));
    expect(await row(app)).toMatchObject({ parent_id: 'food', kind: 'expense', name: 'Home' });
  }
});

it('back to the Kind that is stored: held back by a move all the same', async () => {
  const app = await openLevelMove();
  await app.keep(...moved(HOME, SALES));
  await app.keep({ ...HOUSE, kind: 'expense' }, { switchesKind: true });
  await app.storageBack();
  expect(await row(app)).toMatchObject({ parent_id: 'sales', kind: 'income', name: 'Home' });
  expect(told(app)).toEqual([['failed', 'House']]);
});

it('written first, and moved afterwards before its check: it is not told as not saved', async () => {
  const app = await openLevelMove();
  await app.keep(...moved(HOME, FOOD));
  await app.keep(HOUSE);
  await app.works(holdBack);
  const places: unknown[] = [];
  const movedAfter = new Promise<void>((done) => {
    app.disk.write = async (...write) => {
      await app.works(...write);
      const place = await app.place(HOME.id);
      places.push(place);
      if (place?.parent_id === FOOD.id) done();
    };
  });
  failFirstCheck(app, movedAfter);
  await app.storageBack();
  expect(places).toEqual([
    { parent_id: null, kind: 'expense' },
    { parent_id: null, kind: 'income' },
    { parent_id: 'food', kind: 'expense' },
  ]);
  expect(await row(app)).toMatchObject({ parent_id: 'food', kind: 'expense', name: 'House' });
  expect(told(app)).toEqual([]);
});

const FOOD_INCOME: Category = { ...FOOD, kind: 'income' };

it.each([
  ['a main Category', 'waits too', HOME],
  ['a main Category', 'is waited for', HOME],
  ['a Subcategory', 'waits too', BANK],
  ['a Subcategory', 'is waited for', BANK],
])('%s moves first, then the switch of its new main one lands (%s)', async (_n, press, own) => {
  const app = await openLevelMove();
  await app.keep(...moved(own, FOOD));
  // A save that storage takes sends what waits before it.
  if (press === 'waits too') await app.keep(FOOD_INCOME);
  else await act(() => app.save(FOOD_INCOME));
  await app.storageBack();
  expect(await row(app, own.id)).toMatchObject({ parent_id: 'food', kind: 'income' });
  expect(await app.kindOf(FOOD.id)).toBe('income');
  expect(told(app)).toEqual([]);
});

it('a filed return forbids the waiting switch once a Category with its Entry moved under it', async () => {
  const app = await openLevelMove(filing());
  await app.keep(...moved(BANK, FOOD));
  await app.keep(FOOD_INCOME);
  await app.storageBack();
  expect(await row(app, BANK.id)).toMatchObject({ parent_id: 'food', kind: 'expense' });
  expect(await app.kindOf(FOOD.id)).toBe('expense');
  expect(told(app)).toEqual([['refused', 'Food']]);
});

it.each([
  ['a main Category', HOME, null],
  ['a Subcategory', BANK, 'fees'],
])(
  '%s: its move is held back, and the waiting switch of its new main one lands',
  async (_n, it, from) => {
    const app = await openLevelMove();
    await app.keep(...moved(it, FOOD));
    await app.keep(FOOD_INCOME);
    await app.works(holdBack);
    failFirstCheck(app);
    await app.storageBack();
    expect(await row(app, it.id)).toMatchObject({ parent_id: from, kind: 'expense' });
    expect(await app.kindOf(FOOD.id)).toBe('income');
    expect(told(app)).toEqual([['failed', it.name]]);
  },
);
