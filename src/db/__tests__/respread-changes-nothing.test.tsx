/** A Respread that would change nothing writes nothing; one field of one Installment is enough to write. */
import type { Entry } from '@/domain';
import { act } from '@testing-library/react';
import { expect, it } from 'vitest';

import { readWaitingEntries } from '../repositories/loan-actions-repository';
import { page, said } from './forgive-respread-setup';
import { setUp } from './installment-race-setup';
import { LOAN } from './loan-action-setup';

/** 1,000.00 is left and 4 x 250.00 wait, evenly: just what a Respread would make. */
async function even() {
  const { db, database } = await setUp();
  return { db, here: page(database), waiting: () => readWaitingEntries(db, LOAN) };
}

const ids = (rows: readonly Entry[]) => rows.map((row) => row.id);
/** Everything but the id and the two times. */
const facts = (rows: readonly Entry[]) =>
  rows.map((row) => ({ ...row, id: null, createdAt: null, updatedAt: null }));

it.each([
  ['Account', "account_id = 'other'"],
  ['Category', "category_id = 'other'"],
  ['title', "title = 'Rent share'"],
  ['note', "note = 'He asked for a week'"],
  ['time', 'time_of_day = 3600'],
  ['amount', 'amount = 20000'],
  ['date', "occurred_on = '2027-03-15', due_on = '2027-03-15'"],
])('writes the even set when only the %s of one Installment differs', async (_field, change) => {
  const { db, here, waiting } = await even();
  const untouched = await waiting();
  await db.transaction([
    { sql: `UPDATE entries SET ${change} WHERE id = ?`, params: [untouched[2]?.id ?? null] },
  ]);
  const before = await waiting();
  expect(facts(before)).not.toEqual(facts(untouched));

  expect(said(await act(() => here.press('respread')))).toBe('done');
  const after = await waiting();
  expect(facts(after)).toEqual(facts(untouched));
  expect(ids(after).filter((id) => ids(before).includes(id))).toEqual([]);
});

it('writes nothing and offers no Undo when nothing differs', async () => {
  const { here, waiting } = await even();
  const before = await waiting();
  expect(before).toHaveLength(4);
  // A refusal carries only its reason: there is no Undo to offer.
  expect(await act(() => here.press('respread'))).toEqual({
    kind: 'refused',
    reason: 'already-respread',
  });
  expect(await waiting()).toEqual(before);
});
