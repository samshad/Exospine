// @vitest-environment node
/** Record payment opened while no Installment waited, saved after a Respread made new ones (#700). */
import { afterEach, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { payLoan, readWaitingEntries, respreadLoan } from '../repositories/loan-actions-repository';
import { getLoan } from '../repositories/loans-repository';
import { date, envAt, INSTALLMENTS, LOAN, openLoan } from './loan-action-setup';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const plan = async () =>
  (await readWaitingEntries(client, LOAN)).map((row) => `${row.occurredOn}:${String(row.amount)}`);

async function write(outcome: Awaited<ReturnType<typeof payLoan>>) {
  if (!outcome.ok) throw new Error(outcome.error);
  await client.transaction(outcome.value.statements);
}

it('pays the Installment that is due soonest, not the last one', async () => {
  client = await openLoan();
  await client.transaction([{ sql: "DELETE FROM entries WHERE status = 'scheduled'", params: [] }]);
  const firstOn = date('2027-01-10');
  await write(await respreadLoan(client, { loanId: LOAN, firstOn }, envAt(50, 'respread')));
  const before = await plan();
  expect(before).toHaveLength(4);
  const day = date('2027-01-05');
  await write(
    await payLoan(
      client,
      {
        loanId: LOAN,
        seen: null,
        amount: 25000,
        date: day,
        today: day,
        accountId: null,
        // What the dialog named: nothing waited when it was opened.
        paying: null,
      },
      envAt(100),
    ),
  );
  expect(await plan()).toEqual(before.slice(1));
});

it('a Flexible Loan records the payment on no Installment', async () => {
  client = await openLoan({ countedCategoryId: INSTALLMENTS.countedCategoryId ?? null });
  const day = date('2026-12-01');
  const input = { loanId: LOAN, seen: null, date: day, today: day, accountId: null };
  await write(await payLoan(client, { ...input, amount: 25000, paying: null }, envAt(100)));
  expect(await plan()).toEqual([]);
  expect((await getLoan(client, LOAN))?.paymentsMade).toBe(1);
});

it('the same payment sent twice stores one row and trims once', async () => {
  client = await openLoan();
  const day = date('2026-12-01');
  const input = { loanId: LOAN, seen: null, date: day, today: day, accountId: null };
  const outcome = await payLoan(client, { ...input, amount: 25000, paying: null }, envAt(100));
  await write(outcome);
  const after = await plan();
  expect(after).toHaveLength(3);
  await write(outcome);
  expect(await plan()).toEqual(after);
  expect((await getLoan(client, LOAN))?.paymentsMade).toBe(1);
});
