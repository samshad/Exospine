import { act, renderHook } from '@testing-library/react';
import { expect, it } from 'vitest';

import { type CategoryId, type CivilDate } from '@/domain';

import { useSaveCategory } from '../hooks/use-save-category';
import { useSaveTaxFiling } from '../hooks/use-tax-filing-save';
import { createEntryStatement } from '../repositories/entries-repository';
import { binEntry, openBinDatabase, writeBin } from '../testing/bin-fixture';
import { bookSeed, categorySeed, testBook, testCategory } from '../testing/catalog-fixtures';
import { createMemoryClient } from '../testing/memory-client';
import { wrapperFor } from '../testing/query-wrapper';
import { testTaxFiling } from '../testing/tax-filing-fixture';

it('a Category keeps its Kind when a Tax Filing that covers its Entries waits', async () => {
  const storage = await createMemoryClient();
  const database = await openBinDatabase(() => Promise.resolve(storage));
  const id = 'fees' as CategoryId;
  const category = testCategory({ id, name: 'Fees', kind: 'expense', parentId: null });
  const book = testBook({ name: 'Studio' });
  const occurredOn = '2026-08-10' as CivilDate;
  await writeBin(database, [
    ...bookSeed([book]),
    ...categorySeed([category]),
    createEntryStatement(binEntry('invoice', { categoryId: id, bookId: book.id, occurredOn })),
  ]);
  const { result } = renderHook(() => ({ file: useSaveTaxFiling(), save: useSaveCategory() }), {
    wrapper: wrapperFor(database),
  });
  const works = storage.transaction.bind(storage);
  storage.transaction = () => Promise.reject(new Error('disk full'));
  const filing = testTaxFiling('q3');
  await act(() =>
    expect(result.current.file.mutateAsync({ filing, isNew: true })).rejects.toThrow('Not saved'),
  );
  storage.transaction = works;

  // How the refusal reaches the screen is the plan's to settle: here only what is stored counts.
  await act(() =>
    result.current.save
      .mutateAsync({
        category: { ...category, kind: 'income' },
        switchesKind: true,
        subcategoryOrder: null,
        move: null,
      })
      .catch(() => undefined),
  );
  expect(await database.client.query('SELECT id FROM tax_filings')).toEqual([{ id: 'q3' }]);
  expect(await database.client.query('SELECT kind FROM categories WHERE id = ?', [id])).toEqual([
    { kind: 'expense' },
  ]);
});
