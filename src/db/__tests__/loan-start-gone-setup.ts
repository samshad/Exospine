import { type CivilDate, type Loan, type MinorUnits, utcMillis } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { createElement } from 'react';

import { FiledQuestionProvider } from '../hooks/filed-question-port';
import { useBulkDelete } from '../hooks/use-bulk-writes';
import { useRestoreItem } from '../hooks/use-restore-writes';
import { getEntry } from '../repositories/entries-repository';
import type { SelectionRow } from '../repositories/selection-rows';
import { loanRow } from '../testing/loan-fixture';
import { wrapperFor } from '../testing/query-wrapper';
import { entrySeed } from '../testing/seeds';
import { financedLoan, openSaveApp, STUDIO } from './store-financed-save-setup';

export const FEB_15 = '2026-02-15' as CivilDate;
export const MARCH_1 = '2026-03-01' as CivilDate;

export const amountOf = (cents: number) => cents as MinorUnits;

/** A "Borrow more" row of a store-financed Loan. */
export const borrowedMore = (id: string, cents: number, on: CivilDate = MARCH_1, at = 0) =>
  loanRow(id, financedLoan().id, 'loan-principal', cents, {
    bookId: STUDIO,
    occurredOn: on,
    direction: 'inflow',
    accountId: null,
    createdAt: utcMillis(9_000_000_000_000 + at),
  });

/**
 * `loan` (1,150.00 on January 10) with "Borrow more" of 200.00 on March 1 (or `later`) and
 * 100.00 paid back.
 */
export async function openGoneApp(
  loan: Loan = financedLoan(),
  later = [borrowedMore('more', 20000)],
) {
  const app = await openSaveApp();
  await app.create(loan);
  const paid = loanRow('paid', loan.id, 'loan-payment', 10000, {
    bookId: STUDIO,
    occurredOn: '2026-03-05' as CivilDate,
    direction: 'outflow',
  });
  await app.write(entrySeed([...later, paid]));

  const Wrapper = wrapperFor(app.database);
  const { result } = renderHook(() => ({ bulk: useBulkDelete(), item: useRestoreItem() }), {
    wrapper: ({ children }) =>
      createElement(Wrapper, {
        children: createElement(FiledQuestionProvider, { value: app.ask }, children),
      }),
  });
  const [start] = await app.client.query<{ id: string }>(
    `SELECT id FROM entries WHERE kind = 'loan-principal' ORDER BY occurred_on, created_at, id`,
  );
  if (start === undefined) throw new Error('no start row');
  const startId = start.id;

  /** The January entry deleted in Entries. */
  const deleteStart = async () => {
    const entry = await getEntry(app.client, startId as never);
    await act(() => result.current.bulk.mutateAsync({ rows: [{ entry } as SelectionRow] }));
    app.disk.writes = 0;
  };
  /** The single Restore from Recently Deleted. */
  const restoreStart = async () => {
    const [item] = await app.client.query<{ id: string }>('SELECT id FROM recently_deleted');
    if (item === undefined) throw new Error('nothing in the bin');
    return act(() => result.current.item.mutateAsync({ itemId: item.id }));
  };
  /** Every row a save could write, `updated_at` too. */
  const stored = async () => ({
    loans: await app.client.query('SELECT * FROM loans'),
    entries: await app.client.query('SELECT * FROM entries ORDER BY id'),
    markers: await app.client.query('SELECT * FROM delete_markers ORDER BY rowid'),
    bin: await app.client.query('SELECT * FROM recently_deleted ORDER BY id'),
  });
  const rows = () =>
    app.client.query<{ id: string; amount: number; occurred_on: string }>(
      `SELECT id, amount, occurred_on FROM entries WHERE kind = 'loan-principal'
       ORDER BY occurred_on, created_at, id`,
    );
  return { ...app, startId, deleteStart, restoreStart, stored, rows };
}

export const REFUSED = { kind: 'refused', refusal: { reason: 'start-row-gone' } };
