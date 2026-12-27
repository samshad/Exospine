/** What else is pressed or waits beside a change of Kind that goes last (#738). */
import {
  type Category,
  type CategoryId,
  type CategoryKind,
  type CivilDate,
  type Entry,
  planLevelMove,
  utcMillis,
} from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { expect, it } from 'vitest';

import { useMergeCategory } from '../hooks/use-category-merge';
import {
  useArchiveCategory,
  useDeleteCategory,
  useReorderCategories,
} from '../hooks/use-category-writes';
import { useUndoGroup } from '../hooks/use-undo-group';
import { updateAccountStatement } from '../repositories/account-update-statement';
import { createEntryStatement } from '../repositories/entries-repository';
import { saveKeys } from '../save/save-keys';
import { binEntry, binned } from '../testing/bin-fixture';
import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { wrapperFor } from '../testing/query-wrapper';
import { FEES, filing, SALES, STUDIO } from './kind-switch-setup';
import { FOOD, HOME, openLevelMove, VISA } from './level-move-race-setup';

const LUNCH = testCategory({
  id: 'lunch' as CategoryId,
  name: 'Lunch',
  kind: 'expense',
  parentId: FOOD.id,
});
const TREE = [FEES, FOOD, HOME, SALES];
const onFood = (over: Partial<Entry> = {}) =>
  binEntry('e1', {
    categoryId: FOOD.id,
    bookId: STUDIO.id,
    occurredOn: '2026-08-10' as CivilDate,
    ...over,
  });

type App = Awaited<ReturnType<typeof openLevelMove>>;
type Press = Parameters<App['keep']>;

const moved = (category: Category, parentId: CategoryId | null, kind?: CategoryKind): Press => {
  const plan = planLevelMove({ categoryId: category.id, parentId }, [
    ...TREE.filter(({ id }) => id !== category.id),
    category,
  ]);
  if (!plan.ok) throw new Error(plan.error);
  const { category: row } = plan.value;
  return [{ ...row, kind: kind ?? row.kind }, { move: plan.value }];
};
const UNDER_HOME = moved(FOOD, HOME.id);
const SWITCH: Press = [{ ...FOOD, kind: 'income' }];

const hooksOf = ({ database }: App) =>
  renderHook(
    () => ({
      merge: useMergeCategory(),
      remove: useDeleteCategory(),
      undo: useUndoGroup(),
      archive: useArchiveCategory(),
      reorder: useReorderCategories(),
    }),
    { wrapper: wrapperFor(database) },
  ).result.current;
type Hooks = ReturnType<typeof hooksOf>;

/** Pressed while storage refuses writes, whatever the press answers. */
const keepPress = async ({ disk, works }: App, press: () => Promise<unknown>) => {
  disk.write = () => Promise.reject(new Error('disk full'));
  await act(() => press().catch(() => undefined));
  disk.write = works;
};
const told = (app: App) => app.onLate.mock.calls.map(([late]) => [late.kind, late.category.name]);
const whole = async (app: App) => [await app.brokenTree(), await app.brokenPairs()];

it.each<[string, (hooks: Hooks) => Promise<unknown>]>([
  ['a merge', ({ merge }) => merge.mutateAsync({ source: HOME, target: FEES })],
  ['a delete', ({ remove }) => remove.mutateAsync({ category: HOME })],
])(
  'a level move that waits is told as not saved after %s of its new main Category',
  async (_n, press) => {
    const app = await openLevelMove(createEntryStatement(onFood()));
    const hooks = hooksOf(app);
    await app.keep(...UNDER_HOME);
    await act(() => press(hooks).catch(() => undefined));
    await app.storageBack();
    expect(await app.place(HOME.id)).toBeUndefined();
    expect(await app.place(FOOD.id)).toEqual({ parent_id: null, kind: 'expense' });
    expect(await whole(app)).toEqual([[], []]);
    expect(told(app)).toEqual([['failed', 'Food']]);
  },
);

it('a level move beside an Undo that waits: both land, and the Entry has the new pair', async () => {
  const app = await openLevelMove();
  await binned(app.database, onFood());
  const { undo } = hooksOf(app);
  await keepPress(app, () => undo.mutateAsync('g-e1'));
  await app.keep(...UNDER_HOME);
  await app.storageBack();
  expect(
    await app.storage.query("SELECT category_id, subcategory_id FROM entries WHERE id = 'e1'"),
  ).toEqual([{ category_id: HOME.id, subcategory_id: FOOD.id }]);
  expect(await whole(app)).toEqual([[], []]);
  expect(app.onLate).not.toHaveBeenCalled();
});

it('a level move beside a changed Account that waits: both land', async () => {
  const app = await openLevelMove(createEntryStatement(onFood({ accountId: VISA.id })));
  const change = updateAccountStatement({ ...VISA, name: 'Amex' }, utcMillis(9000));
  await keepPress(app, () => app.database.tracker.write(saveKeys.accountUpdate(VISA.id), [change]));
  await app.keep(...UNDER_HOME);
  await app.storageBack();
  expect(await app.storage.query("SELECT name FROM accounts WHERE id = 'visa'")).toEqual([
    { name: 'Amex' },
  ]);
  expect(await app.place(FOOD.id)).toEqual({ parent_id: HOME.id, kind: 'expense' });
  expect(await whole(app)).toEqual([[], []]);
  expect(app.onLate).not.toHaveBeenCalled();
});

it.each<[string, (hooks: Hooks) => Promise<unknown>, object]>([
  [
    'an archive',
    ({ archive }) => archive.mutateAsync({ category: FOOD, categories: TREE }),
    { is_archived: 1 },
  ],
  [
    'a reorder',
    ({ reorder }) => reorder.mutateAsync({ current: [], groups: [[HOME.id, FEES.id, FOOD.id]] }),
    { sort_order: 2 },
  ],
])(
  '%s of the Category while its switch waits: both land, and nothing is told',
  async (_n, press, shows) => {
    const app = await openLevelMove();
    const hooks = hooksOf(app);
    await app.keep(...SWITCH);
    await keepPress(app, () => press(hooks));
    await app.storageBack();
    expect(await app.storage.query("SELECT * FROM categories WHERE id = 'food'")).toMatchObject([
      { kind: 'income', ...shows },
    ]);
    expect(app.onLate).not.toHaveBeenCalled();
  },
);

it('a switch sent again after its answer was lost is written once, and nothing is told', async () => {
  const app = await openLevelMove(...categorySeed([LUNCH]));
  app.disk.write = async (...write) => {
    await app.works(...write);
    throw new Error('answer lost');
  };
  const press = app.save(SWITCH[0], { subcategoryOrder: [LUNCH.id] });
  await act(() => expect(press).rejects.toThrow('Not saved yet'));
  app.disk.write = app.works;
  const written = await app.rows();
  await app.storageBack();
  expect(await app.kindOf(LUNCH.id)).toBe('income');
  expect(await app.rows()).toEqual(written);
  expect(app.onLate).not.toHaveBeenCalled();
});

it('a rename pressed while the switch is written: both are kept, and nothing is told', async () => {
  const app = await openLevelMove();
  await app.keep(...SWITCH);
  let rename: Promise<unknown> = Promise.resolve();
  app.disk.write = async (...write) => {
    app.disk.write = app.works;
    await app.works(...write);
    rename = app.save({ ...FOOD, name: 'Meals' });
    await new Promise((resolve) => setTimeout(resolve, 20));
  };
  await app.storageBack();
  await act(() => rename);
  expect(await app.storage.query("SELECT name, kind FROM categories WHERE id = 'food'")).toEqual([
    { name: 'Meals', kind: 'income' },
  ]);
  expect(app.onLate).not.toHaveBeenCalled();
});

it.each<[string, Press, Partial<Entry>]>([
  ['a switch', SWITCH, {}],
  ['a Subcategory made a main Category', moved(LUNCH, null, 'income'), { subcategoryId: LUNCH.id }],
])('%s: a filed Entry written after the check refuses it', async (_name, change, over) => {
  const app = await openLevelMove(filing(), ...categorySeed([LUNCH]));
  app.beforeNextWrite(() => Promise.resolve([createEntryStatement(onFood(over))]));
  const result = await act(() => app.save(...change));
  expect(result).toMatchObject({ kind: 'refused', touch: { entries: 1 } });
  expect(await app.kindOf(change[0].id)).toBe('expense');
  expect(await whole(app)).toEqual([[], []]);
});
