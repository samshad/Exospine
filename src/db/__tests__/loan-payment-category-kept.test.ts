/** A waiting Installment with no interest before and after keeps its Category and Subcategory (#744). */
import type { CategoryId, CivilDate } from '@/domain';
import { act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { DbClient } from '../client/db-client';
import { respreadLoan } from '../repositories/loan-actions-repository';
import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { envAt, INSTALLMENTS, LOAN, openLoan } from './loan-action-setup';
import { openOneLeft, record, runUndo, write } from './loan-undo-trim-setup';
import { respread, wait, waitingRows } from './undo-close-setup';
import { openLoanApp, paid } from './undo-loan-setup';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2026-12-19T12:00:00Z') });
});
afterEach(() => {
  vi.useRealTimers();
});

const KEPT = { category: 'bank', sub: 'sub' };

/** The row due on 10 April stands under another Category than the Loan counts today ("old"). */
const underAnother = (client: DbClient, interest: number | null = null) =>
  client.transaction([
    {
      sql: `UPDATE entries SET category_id = 'bank', subcategory_id = 'sub', loan_interest_amount = ?
        WHERE status = 'scheduled' AND occurred_on = '2027-04-10'`,
      params: [interest],
    },
  ]);

const april = async (client: DbClient) =>
  client.query<{ amount: number; category: string | null; sub: string | null }>(
    `SELECT amount, category_id AS category, subcategory_id AS sub FROM entries
     WHERE loan_id = 'loan-1' AND status = 'scheduled' AND occurred_on = '2027-04-10'`,
  );

describe('a waiting Installment without interest that is made smaller', () => {
  it('keeps them when it is restored and trimmed', async () => {
    const app = await openLoanApp([], INSTALLMENTS);
    const old = testCategory({ id: 'old' as CategoryId, name: 'Old' });
    const bank = testCategory({ id: 'bank' as CategoryId, name: 'Bank costs' });
    const under = testCategory({ id: 'sub' as CategoryId, name: 'sub', parentId: bank.id });
    await app.storage.transaction(categorySeed([old, bank, under]));
    await respread(app);
    await underAnother(app.storage);
    const last = (await waitingRows(app)).find((row) => row.occurredOn === '2027-04-10');
    if (last === undefined) throw new Error('No Installment in April');
    wait();
    await app.remove(last);
    wait();
    await app.add(paid('one', 10000, { occurredOn: '2026-12-19' as CivilDate }));
    wait();
    expect(await act(() => app.restoreOne(last.id))).toEqual({ kind: 'restored' });
    expect(await april(app.storage)).toEqual([{ amount: 15000, ...KEPT }]);
  });

  it.each([
    ['none', null],
    ['zero', 0],
  ])('keeps them when a payment trims it, stored interest %s', async (_, interest) => {
    const client = await openLoan();
    await underAnother(client, interest);
    await record(client, 35000, 100, 'a');
    expect(await april(client)).toEqual([{ amount: 15000, ...KEPT }]);
    await client.close();
  });

  it('keeps them when an Undo brings it back trimmed', async () => {
    const client = await openOneLeft();
    await underAnother(client);
    const payment = await record(client, 10000, 100, 'a');
    const firstOn = '2027-04-01' as CivilDate;
    await write(client, await respreadLoan(client, { loanId: LOAN, firstOn }, envAt(150, 'b')));
    await runUndo(client, payment);
    expect(await april(client)).toEqual([{ amount: 10000, ...KEPT }]);
    await client.close();
  });
});
