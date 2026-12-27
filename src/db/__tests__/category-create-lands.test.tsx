/** A new Category that was stored, but whose answer was lost, holds up nothing (#738). */
import { type Category, type CategoryId, planLevelMove } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { expect, it } from 'vitest';

import { useCreateCategory } from '../hooks/use-category-writes';
import { testCategory } from '../testing/catalog-fixtures';
import { wrapperFor } from '../testing/query-wrapper';
import { BANK, FEES, SALES } from './kind-switch-setup';
import { FOOD, HOME, openLevelMove } from './level-move-race-setup';

const PETS = testCategory({ id: 'pets' as CategoryId, name: 'Pets', kind: 'expense' });
const TREE = [FEES, BANK, SALES, FOOD, HOME, PETS];

/** "Pets" is stored, and its insert still waits: the answer never came. */
async function openWithLostAnswer() {
  const app = await openLevelMove();
  const { result } = renderHook(() => useCreateCategory(), { wrapper: wrapperFor(app.database) });
  app.disk.write = async (...write) => {
    await app.works(...write);
    throw new Error('answer lost');
  };
  await act(() => expect(result.current.mutateAsync(PETS)).rejects.toThrow('Not saved yet'));
  return app;
}

const moveUnderHome = (category: Category) => {
  const plan = planLevelMove({ categoryId: category.id, parentId: HOME.id }, TREE);
  if (!plan.ok) throw new Error(plan.error);
  return [plan.value.category, { move: plan.value }] as const;
};

/** Storage is back: which of the two that wait is written first. */
async function landsInOrder({ sent, storageBack }: Awaited<ReturnType<typeof openLevelMove>>) {
  const before = sent.length;
  await storageBack();
  const writes = sent.slice(before).map((batch) => batch.map(({ sql }) => sql).join());
  return writes.map((sql) => (sql.includes('INSERT INTO categories') ? 'create' : 'change'));
}

it('a switch of the new Category lands after it', async () => {
  const app = await openWithLostAnswer();
  await app.keep({ ...PETS, kind: 'income' }, { switchesKind: true });
  expect(await landsInOrder(app)).toEqual(['create', 'change']);
  expect(await app.kindOf(PETS.id)).toBe('income');
  expect(app.onLate).not.toHaveBeenCalled();
});

it.each([
  ['the new Category', PETS],
  ['another Category', FOOD],
])('a level move of %s lands after it', async (_name, moved) => {
  const app = await openWithLostAnswer();
  await app.keep(...moveUnderHome(moved));
  expect(await landsInOrder(app)).toEqual(['create', 'change']);
  expect(await app.place(moved.id)).toEqual({ parent_id: HOME.id, kind: 'expense' });
  expect(await app.kindOf(PETS.id)).toBe('expense');
  expect(app.onLate).not.toHaveBeenCalled();
});

it('the insert sent again leaves the row that is there as it is', async () => {
  const app = await openWithLostAnswer();
  await app.works([
    {
      sql: "UPDATE categories SET name = 'Cats', sort_order = 40, updated_at = 9 WHERE id = 'pets'",
    },
  ]);
  const row = () => app.storage.query("SELECT * FROM categories WHERE id = 'pets'");
  const before = await row();
  app.disk.write = app.works;
  await app.storageBack();
  expect(await row()).toEqual(before);
});

it('a new Category refused for another reason still counts as unsaved', async () => {
  const app = await openLevelMove();
  const { result } = renderHook(() => useCreateCategory(), { wrapper: wrapperFor(app.database) });
  const nameless = { ...PETS, name: null } as unknown as Category;
  await act(() => expect(result.current.mutateAsync(nameless)).rejects.toThrow('Not saved yet'));
  await act(() => app.database.tracker.flush());
  expect(app.database.tracker.getState().unsavedCount).toBe(1);
  expect(await app.kindOf(PETS.id)).toBeUndefined();
});
