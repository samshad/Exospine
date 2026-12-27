// @vitest-environment node
import { type AccountId, type CategoryId, type EntryId, utcMillis } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import {
  forgiveLoan,
  lendMore,
  type LoanActionOutcome,
  readWaitingEntries,
  respreadLoan,
} from '../repositories/loan-actions-repository';
import { createEntryStatement } from '../repositories/entries-repository';
import { getLoan } from '../repositories/loans-repository';
import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { testEntry } from '../testing/entry-fixture';
import {
  date,
  envAt,
  INSTALLMENTS,
  LOAN,
  loanRows,
  openLoan,
  TODAY,
  waitingAmounts,
} from './loan-action-setup';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

async function write(outcome: LoanActionOutcome) {
  if (!outcome.ok) throw new Error(`refused: ${outcome.error}`);
  await client.transaction(outcome.value.statements);
}

describe('lending or borrowing more', () => {
  it('adds a Principal row to a Flexible Loan and raises Started (story 85)', async () => {
    client = await openLoan({});
    await write(
      await lendMore(
        client,
        { loanId: LOAN, seen: null, amount: 5000, date: TODAY, accountId: null },
        envAt(100),
      ),
    );
    expect((await getLoan(client, LOAN))?.started).toBe(105000);
    const more = (await loanRows(client)).filter((row) => row.kind === 'loan-principal');
    expect(more.map((row) => row.amount)).toEqual([100000, 5000]);
  });

  it('refuses an unknown Account', async () => {
    client = await openLoan({});
    const outcome = await lendMore(
      client,
      { loanId: LOAN, seen: null, amount: 5000, date: TODAY, accountId: 'nope' as AccountId },
      envAt(100),
    );
    expect(outcome).toEqual({ ok: false, error: 'account' });
  });

  it("refuses a date before the Loan's start", async () => {
    client = await openLoan({});
    const outcome = await lendMore(
      client,
      { loanId: LOAN, seen: null, amount: 5000, date: date('2026-11-30'), accountId: null },
      envAt(100),
    );
    expect(outcome).toEqual({ ok: false, error: 'before-start' });
  });

  it('refuses an Installments Loan', async () => {
    client = await openLoan();
    const outcome = await lendMore(
      client,
      { loanId: LOAN, seen: null, amount: 5000, date: TODAY, accountId: null },
      envAt(100),
    );
    expect(outcome).toEqual({ ok: false, error: 'not-flexible' });
  });
});

describe('forgiving a Loan', () => {
  const forgive = (categoryId: CategoryId | null) =>
    forgiveLoan(
      client,
      { loanId: LOAN, seen: null, date: TODAY, categoryId, left: 100000 },
      envAt(100),
    );

  it('writes one Forgiveness row for what is left, counted with its Category, and settles (stories 86, 87)', async () => {
    client = await openLoan();
    const income = testCategory({ id: 'income' as CategoryId, name: 'Gifts', kind: 'income' });
    await client.transaction(categorySeed([income]));
    await write(await forgive(income.id));
    const rows = await loanRows(client);
    expect(rows.filter((row) => row.kind === 'loan-forgiveness')).toMatchObject([
      { amount: 100000, category_id: 'income', title: 'Forgiven: Loan to Sam' },
    ]);
    expect(await waitingAmounts(client)).toEqual([]);
    expect((await getLoan(client, LOAN))?.remaining).toBe(0);
  });

  it('keeps no Category when the forgiven amount is not counted', async () => {
    client = await openLoan();
    await write(await forgive(null));
    const row = (await loanRows(client)).find((found) => found.kind === 'loan-forgiveness');
    expect(row?.category_id).toBeNull();
  });

  it('refuses a settled Loan', async () => {
    client = await openLoan();
    await write(await forgive(null));
    expect(await forgive(null)).toEqual({ ok: false, error: 'settled' });
  });
});

describe('respreading a Loan', () => {
  it('replaces the waiting Installments with an even set over what is left (story 90)', async () => {
    client = await openLoan();
    // One waiting Installment is deleted from the Entries list, and 100.00 is paid outside the plan.
    const [gone] = await readWaitingEntries(client, LOAN);
    await client.transaction([
      { sql: 'DELETE FROM entries WHERE id = ?', params: [gone?.id ?? ''] },
      createEntryStatement(
        testEntry({
          id: 'paid' as EntryId,
          loanId: LOAN,
          kind: 'loan-payment',
          direction: 'inflow',
          accountId: null,
          categoryId: 'old' as CategoryId,
          amount: 10000 as never,
          occurredOn: date('2026-12-15'),
          updatedAt: utcMillis(2),
        }),
      ),
    ]);
    expect(await waitingAmounts(client)).toEqual([25000, 25000, 25000]);
    await write(await respreadLoan(client, { loanId: LOAN }, envAt(100)));
    expect(await waitingAmounts(client)).toEqual([30000, 30000, 30000]);
    const dues = (await readWaitingEntries(client, LOAN)).map((row) => row.dueOn);
    expect(dues).toEqual(['2027-02-10', '2027-03-10', '2027-04-10']);
  });

  it('refuses a Flexible Loan, and a settled one with nothing left to spread', async () => {
    client = await openLoan({});
    expect(await respreadLoan(client, { loanId: LOAN }, envAt(100))).toEqual({
      ok: false,
      error: 'not-installments',
    });
    await client.close();
    client = await openLoan(INSTALLMENTS);
    await write(
      await forgiveLoan(
        client,
        { loanId: LOAN, seen: null, date: TODAY, categoryId: null, left: 100000 },
        envAt(100),
      ),
    );
    expect(await respreadLoan(client, { loanId: LOAN }, envAt(101))).toEqual({
      ok: false,
      error: 'settled',
    });
  });
});
