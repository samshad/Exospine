// @vitest-environment node
import { utcMillis } from '@/domain';
import { afterEach, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { payLoan, readWaitingEntries } from '../repositories/loan-actions-repository';
import { undoLoanAction } from '../repositories/loan-undo-repository';
import { envAt, LOAN, openLoan, TODAY } from './loan-action-setup';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

/** Everything a payment can write: every Entry and every Delete Marker, all columns. */
const stored = async () => ({
  entries: await client.query('SELECT * FROM entries ORDER BY id'),
  markers: await client.query('SELECT * FROM delete_markers ORDER BY id'),
});

/** Writes one payment; gives its Undo record and a way to send the very same write again. */
async function paid(onInstallment: boolean, amount: number) {
  client = await openLoan();
  const [first] = await readWaitingEntries(client, LOAN);
  const paying = onInstallment ? (first?.id ?? null) : null;
  const outcome = await payLoan(
    client,
    { loanId: LOAN, seen: null, amount, date: TODAY, today: TODAY, accountId: null, paying },
    envAt(100),
  );
  if (!outcome.ok) throw new Error(outcome.error);
  const { statements, undo } = outcome.value;
  const send = () => client.transaction(statements);
  await send();
  return { undo, send };
}

const CASES = [
  ['on an Installment, in part', true, 10000],
  ['on an Installment, in full', true, 25000],
  ['on an Installment, that settles the Loan', true, 100000],
  ['on no Installment', false, 30000],
  ['on no Installment, that settles the Loan', false, 100000],
] as const;

it.each(CASES)('a payment %s that was undone writes nothing when sent again', async (...one) => {
  const { undo, send } = await paid(one[1], one[2]);
  const plan = await undoLoanAction(client, undo, 'u', utcMillis(200));
  if (!plan.ok) throw new Error(plan.error);
  await client.transaction(plan.value);
  const before = await stored();
  await send();
  expect(await stored()).toEqual(before);
});

it.each(CASES)('a payment %s that was saved writes nothing when sent again', async (...one) => {
  const { send } = await paid(one[1], one[2]);
  await client.transaction([
    { sql: "UPDATE entries SET amount = 777 WHERE status = 'scheduled'", params: [] },
  ]);
  const before = await stored();
  await send();
  expect(await stored()).toEqual(before);
});
