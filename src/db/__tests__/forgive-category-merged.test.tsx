/** A kept Forgive never counts in a Category that was merged or deleted before it is written. */
import type { CategoryId } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { expect, it } from 'vitest';

import { useMergeCategory } from '../hooks/use-category-merge';
import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { wrapperFor } from '../testing/query-wrapper';
import { said, start as startLoan } from './forgive-respread-setup';
import { TODAY } from './installment-race-setup';
import { LOAN } from './loan-action-setup';

const source = testCategory({ id: 'source' as CategoryId, name: 'Source' });
const target = testCategory({ id: 'target' as CategoryId, name: 'Target' });
const DELETED = { sql: "DELETE FROM categories WHERE id = 'source'" };
const ARCHIVED = { sql: "UPDATE categories SET is_archived = 1 WHERE id = 'source'" };

async function start() {
  const s = await startLoan();
  await s.meanwhile(...categorySeed([source, target]));
  return {
    ...s,
    forgive: (categoryId: CategoryId | null) =>
      s.here
        .hooks()
        .forgive.mutateAsync({ loanId: LOAN, seen: null, date: TODAY, categoryId, left: 100000 }),
    counted: async () =>
      (
        await s.db.query<{ category_id: string | null }>(
          "SELECT category_id FROM entries WHERE kind = 'loan-forgiveness'",
        )
      ).map((row) => row.category_id),
  };
}

it('merged away while a Respread before it was kept too: nothing is forgiven', async () => {
  const s = await start();
  const { result } = renderHook(() => useMergeCategory(), { wrapper: wrapperFor(s.database) });
  await s.keep(() => s.here.press('respread'));
  await s.keep(() => s.forgive(source.id));
  await s.keep(() => result.current.mutateAsync({ source, target }));
  await s.flush();
  expect(await s.counted()).toEqual([]);
  expect(await s.waiting()).toEqual([33333, 33333, 33334]);
  expect(s.here.late).toEqual(['done', 'category-gone']);
  expect(s.unsaved()).toBe(0);
});

it('deleted while it is kept: the write is held back and nothing on the Loan moves', async () => {
  const s = await start();
  const before = await s.waitingIds();
  await s.keep(() => s.forgive(source.id));
  await s.meanwhile(DELETED);
  await s.flush();
  expect(await s.counted()).toEqual([]);
  expect(await s.waitingIds()).toEqual(before);
  expect(await s.waiting()).toEqual([25000, 25000, 25000]);
  expect(s.here.late).toEqual(['category-gone']);
});

it('deleted before the press: refused at once', async () => {
  const s = await start();
  await s.meanwhile(DELETED);
  expect(said(await act(() => s.forgive(source.id)))).toBe('category-gone');
  expect(await s.counted()).toEqual([]);
});

it.each([
  ['in a Category archived meanwhile', source.id, ARCHIVED],
  ['in no Category', null, DELETED],
])('still forgives when counted %s', async (_, categoryId, change) => {
  const s = await start();
  await s.keep(() => s.forgive(categoryId));
  await s.meanwhile(change);
  await s.flush();
  expect(await s.counted()).toEqual([categoryId]);
  expect(await s.waiting()).toEqual([]);
  expect(s.here.late).toEqual(['done']);
});
