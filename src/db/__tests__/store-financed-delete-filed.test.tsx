import type { CivilDate, EntryId, FiledQuestion } from '@/domain';
import { DeclinedWriteError } from '@/shared/lib/retrying-save';
import { act, renderHook } from '@testing-library/react';
import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { FiledQuestionProvider } from '../hooks/filed-question-port';
import { useBulkDelete } from '../hooks/use-bulk-writes';
import type { SelectionRow } from '../repositories/selection-rows';
import { getEntry } from '../repositories/entries-repository';
import { bookSeed, categorySeed, testBook, testCategory } from '../testing/catalog-fixtures';
import { testEntry } from '../testing/entry-fixture';
import { taxFilingStatement, testTaxFiling } from '../testing/tax-filing-fixture';
import { forceTax, START } from './financed-tax-setup';
import { COSTS, STUDIO } from './tax-gap-setup';
import { openLoanApp } from './undo-loan-setup';

const Q1 = { periodStart: '2026-01-01' as CivilDate, periodEnd: '2026-03-31' as CivilDate };
const Q2 = { periodStart: '2026-04-01' as CivilDate, periodEnd: '2026-06-30' as CivilDate };

/**
 * A Loan of 1,000.00 started on START with 150.00 of tax on it, beside an ordinary taxed Entry
 * `sale` of the same Book and day. `loan` changes which Loan it is.
 */
async function open(period = Q1, loan: Parameters<typeof openLoanApp>[1] = {}, bookId = STUDIO) {
  const sale = testEntry({ id: 'sale' as EntryId, bookId: STUDIO, occurredOn: START });
  const app = await openLoanApp([sale], {
    direction: 'borrowed',
    bookId: STUDIO,
    countedCategoryId: COSTS,
    ...loan,
  });
  await app.storage.transaction([
    ...bookSeed([testBook({ id: STUDIO, name: 'Studio' })]),
    ...categorySeed([testCategory({ id: COSTS, name: 'Costs', kind: 'expense' })]),
    {
      sql: `UPDATE entries SET account_id = NULL, book_id = ?, direction = 'inflow', occurred_on = ?
        WHERE id = 'start'`,
      params: [bookId, START],
    },
    forceTax('start', 15000),
    forceTax('sale', 1500),
    taxFilingStatement(testTaxFiling('filed', period)),
  ]);
  const ask = vi.fn<(question: FiledQuestion) => Promise<boolean>>().mockResolvedValue(true);
  const Wrapper = app.wrapper;
  const { result } = renderHook(() => useBulkDelete(), {
    wrapper: ({ children }) =>
      createElement(Wrapper, {
        children: createElement(FiledQuestionProvider, { value: ask }, children),
      }),
  });
  const remove = async (...ids: string[]) => {
    const found = await Promise.all(ids.map((id) => getEntry(app.storage, id as EntryId)));
    const rows = found.map((entry) => ({ entry }) as SelectionRow);
    return act(() => result.current.mutateAsync({ rows }));
  };
  return { ...app, ask, remove };
}

describe('"Change a filed return?" on the delete of a financed start (#710)', () => {
  it('asks when the start row is deleted alone, and "Delete anyway" deletes', async () => {
    const app = await open();
    await app.remove('start');
    expect(app.ask).toHaveBeenCalledTimes(1);
    expect(app.ask.mock.calls[0]?.[0].confirm).toBe('Delete anyway');
    expect(await app.entries()).toEqual(['sale']);
  });

  it('deletes nothing on "Go back"', async () => {
    const app = await open();
    app.ask.mockResolvedValue(false);
    await expect(app.remove('start')).rejects.toThrow(DeclinedWriteError);
    expect(await app.entries()).toEqual(['sale', 'start']);
    expect(await app.bin()).toEqual([]);
  });

  it('asks one question for the start row and a taxed Entry of the same period', async () => {
    const app = await open();
    await app.remove('start', 'sale');
    expect(app.ask).toHaveBeenCalledTimes(1);
    expect(app.ask.mock.calls[0]?.[0].text).toContain('2 entries are dated inside');
    expect(await app.entries()).toEqual([]);
  });

  it.each([
    ['of a Loan lent out', () => open(Q1, { direction: 'lent' })],
    ['dated outside every filed period', () => open(Q2)],
    ['in a Home Book', () => open(Q1, {}, 'home' as typeof STUDIO)],
    [
      'without tax',
      async () => {
        const app = await open();
        const sql = `UPDATE entries SET tax_rate = NULL, tax_amount = NULL, tax_label = NULL,
          tax_is_manual = 0 WHERE id = 'start'`;
        await app.storage.transaction([{ sql, params: [] }]);
        return app;
      },
    ],
  ])('asks nothing for the start row %s', async (_, openIt) => {
    const app = await openIt();
    await app.remove('start');
    expect(app.ask).not.toHaveBeenCalled();
    expect(await app.entries()).toEqual(['sale']);
  });
});
