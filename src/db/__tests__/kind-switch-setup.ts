import { act, renderHook } from '@testing-library/react';
import { expect, vi } from 'vitest';

import { type Category, type CategoryId, type CivilDate, type TaxFiling } from '@/domain';

import type { Statement } from '../client/db-client';
import {
  type LateCategorySave,
  type SaveCategoryInput,
  useSaveCategory,
} from '../hooks/use-save-category';
import { createEntryStatement } from '../repositories/entries-repository';
import { binEntry, openBinDatabase, writeBin } from '../testing/bin-fixture';
import { bookSeed, categorySeed, testBook, testCategory } from '../testing/catalog-fixtures';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { wrapperFor } from '../testing/query-wrapper';
import { taxFilingStatement, testTaxFiling } from '../testing/tax-filing-fixture';

export const FEES = testCategory({ id: 'fees' as CategoryId, name: 'Fees', kind: 'expense' });
export const BANK = testCategory({
  id: 'bank' as CategoryId,
  name: 'Bank',
  kind: 'expense',
  parentId: FEES.id,
});
export const SALES = testCategory({ id: 'sales' as CategoryId, name: 'Sales', kind: 'income' });
export const STUDIO = testBook({ name: 'Studio' });

export const filing = (over: Partial<TaxFiling> = {}): Statement =>
  taxFilingStatement(testTaxFiling('q3', over));

/** One Entry of "Fees" on 2026-08-10, and the save of a Category through its hook. */
export async function openKindSwitch(...seed: readonly Statement[]) {
  const storage = await createMemoryClient();
  const counts = createMemoryStorage();
  const database = await openBinDatabase(() => Promise.resolve(storage), undefined, counts);
  await writeBin(database, [
    ...bookSeed([STUDIO]),
    ...categorySeed([FEES, BANK, SALES]),
    createEntryStatement(
      binEntry('invoice', {
        categoryId: FEES.id,
        subcategoryId: BANK.id,
        bookId: STUDIO.id,
        occurredOn: '2026-08-10' as CivilDate,
      }),
    ),
    ...seed,
  ]);
  const works = storage.transaction.bind(storage);
  const sent: (readonly Statement[])[] = [];
  /** What storage does with a write: `works` runs it. */
  const disk = { write: works };
  storage.transaction = (statements, ...rest) => {
    sent.push(statements);
    return disk.write(statements, ...rest);
  };
  const onLate = vi.fn<(late: LateCategorySave) => void>();
  const { result } = renderHook(() => useSaveCategory(onLate), {
    wrapper: wrapperFor(database),
  });
  const save = (category: Category, over: Partial<SaveCategoryInput> = {}) =>
    result.current.mutateAsync({
      category,
      // As a form that was opened before any of the test's writes: only "Sales" is income.
      switchesKind: category.kind !== (category.id === SALES.id ? 'income' : 'expense'),
      subcategoryOrder: null,
      move: null,
      ...over,
    });
  const kindOf = async (id: CategoryId) =>
    (await storage.query<{ kind: string }>('SELECT kind FROM categories WHERE id = ?', [id]))[0]
      ?.kind;
  return {
    database,
    /** What the next start would say was lost. */
    counts,
    storage,
    disk,
    works,
    sent,
    onLate,
    save,
    kindOf,
    /** Pressed while storage refuses writes: the Save Tracker keeps it. */
    keep: async (...press: Parameters<typeof save>) => {
      disk.write = () => Promise.reject(new Error('disk full'));
      await act(() => expect(save(...press)).rejects.toThrow('Not saved yet'));
      disk.write = works;
    },
    storageBack: () =>
      act(async () => {
        await database.tracker.flush();
        await database.tracker.settle(5000);
        expect(database.tracker.getState().unsavedCount).toBe(0);
      }),
  };
}

export const toIncome = (over: Partial<Category> = {}): Category => ({
  ...FEES,
  kind: 'income',
  ...over,
});
