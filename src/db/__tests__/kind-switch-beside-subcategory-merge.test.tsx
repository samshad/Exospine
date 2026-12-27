/** A Subcategory is merged while a Kind switch of its main Category waits (#738). */
import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import type { Category, CategoryId } from '@/domain';

import { useMergeCategory } from '../hooks/use-category-merge';
import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { wrapperFor } from '../testing/query-wrapper';
import { BANK, FEES, toIncome } from './kind-switch-setup';
import { FOOD, openLevelMove } from './level-move-race-setup';

const sub = (id: string, parent: Category) =>
  testCategory({ id: id as CategoryId, name: id, kind: 'expense', parentId: parent.id });
const POSTAGE = sub('postage', FEES);
const SNACKS = sub('snacks', FOOD);

/** "Bank" holds the Entry; `merge` merges it into `target`. */
async function openMerge(target: Category) {
  const app = await openLevelMove(...categorySeed([POSTAGE, SNACKS]));
  const onLate = vi.fn();
  const { result } = renderHook(() => useMergeCategory(onLate), {
    wrapper: wrapperFor(app.database),
  });
  const merge = () => result.current.mutateAsync({ source: BANK, target });
  const entry = async () =>
    (
      await app.storage.query(
        "SELECT category_id, subcategory_id FROM entries WHERE id = 'invoice'",
      )
    )[0];
  const whole = async () => {
    expect(await app.brokenTree()).toEqual([]);
    expect(await app.brokenPairs()).toEqual([]);
  };
  return { app, onLate, merge, entry, whole };
}

/** The merge is pressed after the switch of "Fees" was kept: it lands, the switch does not. */
async function mergeBeside(press: string, target: Category) {
  const { app, onLate, merge, entry, whole } = await openMerge(target);
  await app.keep(toIncome());
  if (press === 'waits too') {
    app.disk.write = () => Promise.reject(new Error('disk full'));
    await act(() => expect(merge()).rejects.toThrow('Not saved yet'));
    app.disk.write = app.works;
  } else {
    expect(await act(merge)).toEqual({ kind: 'merged' });
  }
  await app.storageBack();
  await whole();
  expect(await app.kindOf(FEES.id)).toBe('expense');
  expect(await app.kindOf(FOOD.id)).toBe('expense');
  expect(await app.kindOf(BANK.id)).toBeUndefined();
  const told = app.onLate.mock.calls.map(([late]) => [late.kind, late.category.name]);
  expect(told).toEqual([['failed', 'Fees']]);
  expect(onLate).not.toHaveBeenCalled();
  /** The switch once more: it lands, and nothing more is told. */
  const again = async () => {
    await act(() => app.save(toIncome()));
    await whole();
    expect(await app.kindOf(FEES.id)).toBe('income');
    expect(app.onLate).toHaveBeenCalledTimes(1);
  };
  return { app, entry, again };
}

const PRESSES = ['is waited for', 'waits too'];

it.each(PRESSES)(
  'under the same main Category: the merge lands, the switch is told and lands when pressed again (%s)',
  async (press) => {
    const { app, entry, again } = await mergeBeside(press, POSTAGE);
    const pair = { category_id: 'fees', subcategory_id: 'postage' };
    expect(await app.place(POSTAGE.id)).toEqual({ parent_id: 'fees', kind: 'expense' });
    expect(await entry()).toEqual(pair);
    await again();
    expect(await app.place(POSTAGE.id)).toEqual({ parent_id: 'fees', kind: 'income' });
    expect(await entry()).toEqual(pair);
  },
);

it.each(PRESSES)(
  'under another main Category: the merge lands, and its Entry stays an expense when the switch is pressed again (%s)',
  async (press) => {
    const { app, entry, again } = await mergeBeside(press, SNACKS);
    const pair = { category_id: 'food', subcategory_id: 'snacks' };
    const place = { parent_id: 'food', kind: 'expense' };
    expect(await app.place(SNACKS.id)).toEqual(place);
    expect(await entry()).toEqual(pair);
    await again();
    expect(await app.kindOf(FOOD.id)).toBe('expense');
    expect(await app.place(SNACKS.id)).toEqual(place);
    expect(await entry()).toEqual(pair);
  },
);

it('pressed when the switch has landed: the Kinds differ, so the merge is refused', async () => {
  const { app, merge, entry, whole } = await openMerge(SNACKS);
  await act(() => app.save(toIncome()));
  expect(await act(merge)).toEqual({ kind: 'refused', refusal: 'kind-differs' });
  await whole();
  expect(await app.place(BANK.id)).toEqual({ parent_id: 'fees', kind: 'income' });
  expect(await app.place(SNACKS.id)).toEqual({ parent_id: 'food', kind: 'expense' });
  expect(await entry()).toEqual({ category_id: 'fees', subcategory_id: 'bank' });
});
