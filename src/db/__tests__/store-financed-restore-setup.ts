import type { CivilDate, EntryId, TaxFiling } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { createElement } from 'react';

import { FiledQuestionProvider } from '../hooks/filed-question-port';
import { useBulkDelete } from '../hooks/use-bulk-writes';
import { useDeleteLoan, useUndoDeleteLoan } from '../hooks/use-loan-delete';
import { useRestoreGroup, useRestoreItem, useRestoreLinkChoice } from '../hooks/use-restore-writes';
import { getEntry } from '../repositories/entries-repository';
import type { SelectionRow } from '../repositories/selection-rows';
import { testEntry } from '../testing/entry-fixture';
import { wrapperFor } from '../testing/query-wrapper';
import { entrySeed } from '../testing/seeds';
import { taxFilingStatement, testTaxFiling } from '../testing/tax-filing-fixture';
import { forceTax } from './financed-tax-setup';
import { byHand, financedLoan, openSaveApp, START, STUDIO } from './store-financed-save-setup';

export const Q1 = testTaxFiling('q1', {
  periodStart: '2026-01-01' as CivilDate,
  periodEnd: '2026-03-31' as CivilDate,
});
export const Q2 = testTaxFiling('q2', {
  periodStart: '2026-04-01' as CivilDate,
  periodEnd: '2026-06-30' as CivilDate,
});

/**
 * A financed Loan with 150.00 of tax and an ordinary taxed sale of the same day, then `filing`
 * filed; the Loan hooks and the Restore hooks share one "Change a filed return?".
 */
export async function openRestoreApp(filing: TaxFiling = Q1) {
  const app = await openSaveApp();
  await app.create(financedLoan(), byHand());
  await app.write([
    ...entrySeed([testEntry({ id: 'sale' as EntryId, bookId: STUDIO, occurredOn: START })]),
    forceTax('sale', 1500),
    taxFilingStatement(filing),
  ]);
  const Wrapper = wrapperFor(app.database);
  const { result } = renderHook(
    () => ({
      bulk: useBulkDelete(),
      loan: useDeleteLoan(),
      undoLoan: useUndoDeleteLoan(),
      item: useRestoreItem(),
      group: useRestoreGroup(),
      withLoan: useRestoreLinkChoice('loan', 'with'),
    }),
    {
      wrapper: ({ children }) =>
        createElement(Wrapper, {
          children: createElement(FiledQuestionProvider, { value: app.ask }, children),
        }),
    },
  );
  const startId = (
    await app.client.query<{ id: string }>(`SELECT id FROM entries WHERE kind = 'loan-principal'`)
  )[0]?.id;
  if (startId === undefined) throw new Error('no start row');

  const remove = async (...ids: string[]) => {
    const rows = await Promise.all(
      ids.map(async (id) => ({ entry: await getEntry(app.client, id as EntryId) }) as SelectionRow),
    );
    await act(() => result.current.bulk.mutateAsync({ rows }));
  };
  const removeLoan = () =>
    act(() => result.current.loan.mutateAsync({ loanId: financedLoan().id }));
  const bin = () =>
    app.client.query<{ id: string; group_id: string; item_type: string }>(
      'SELECT * FROM recently_deleted ORDER BY id',
    );
  const item = async () => {
    const [first] = await bin();
    if (first === undefined) throw new Error('nothing in the bin');
    return first;
  };
  const restoreItem = async (itemId?: string) => {
    const id = itemId ?? (await item()).id;
    return act(() => result.current.item.mutateAsync({ itemId: id }));
  };
  const restoreAll = async () => {
    const { group_id } = await item();
    return act(() => result.current.group.mutateAsync(group_id));
  };
  const stored = async () => ({
    entries: await app.client.query('SELECT * FROM entries ORDER BY id'),
    bin: await bin(),
  });
  /** How many questions `run` put. */
  const asks = async (run: () => Promise<unknown>) => {
    const before = app.ask.mock.calls.length;
    await run();
    return app.ask.mock.calls.length - before;
  };
  return {
    ...app,
    result,
    startId,
    remove,
    removeLoan,
    bin,
    restoreItem,
    restoreAll,
    stored,
    asks,
  };
}
