/**
 * Two payments kept by the Save Tracker, on different Installments of one Loan of 1000.00
 * (4 x 250.00), each planned before the other landed: never more than the Loan is paid, and the
 * waiting Installments always add up to what is left.
 */
import type { EntryId } from '@/domain';
import { waitFor } from '@testing-library/react';
import { expect, it } from 'vitest';

import { keptThenSaved, payer, setUp } from './installment-race-setup';

const sum = (amounts: readonly number[]) => amounts.reduce((total, one) => total + one, 0);

it.each([
  [80000, 25000],
  [20000, 20000],
])('kept payments of %s and %s on two Installments fit the Loan', async (january, february) => {
  const setup = await setUp();
  const rows = await setup.db.query<{ id: string }>(
    `SELECT id FROM entries WHERE status = 'scheduled' ORDER BY occurred_on`,
  );
  const one = payer(setup.database, setup.first.id);
  const two = payer(setup.database, rows[1]?.id as EntryId);
  await keptThenSaved(setup, [() => one.press(true, january), () => two.press(true, february)]);
  await waitFor(() => {
    expect([...one.late, ...two.late]).toHaveLength(2);
  });
  const paid = sum(await setup.payments());
  expect(paid).toBeLessThanOrEqual(100000);
  expect(sum(await setup.waiting())).toBe(100000 - paid);
});
