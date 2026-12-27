/** The Undo of a deleted Loan payment that was kept, then refused when it was tried again. */
import { entrySeed } from '@/db/testing';
import { loanRow, loanStatement, testLoan } from '@/db/testing/loan-fixture';
import type { LoanId } from '@/domain';
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { openKeptApp } from './helpers/kept-app';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
  window.sessionStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
});

const CAR = 'l-car' as LoanId;
const SETTLED =
  'This loan is already settled, so this entry cannot be restored. It is still in Recently Deleted.';

it.each([
  ['on the same page', null],
  ['on another page', '/accounts'],
])('says why once, %s', async (_, otherPage) => {
  const { user, query, meanwhile, go, refuse, mend, retry, settle } = await openKeptApp(
    '/entries',
    [
      loanStatement(testLoan({ id: CAR, name: 'Car loan', direction: 'borrowed' })),
      ...entrySeed([
        loanRow('start', CAR, 'loan-principal', 100000, { direction: 'inflow' }),
        loanRow('old', CAR, 'loan-payment', 25000, { title: 'Paid back' }),
      ]),
    ],
  );
  await user.click(await screen.findByRole('checkbox', { name: 'Select Paid back' }));
  await user.click(await screen.findByRole('button', { name: 'Delete' }));
  const undo = await screen.findByRole('button', { name: 'Undo' });
  refuse();
  await user.click(undo);
  await settle();
  expect(screen.queryByText(SETTLED)).toBeNull();
  await meanwhile(entrySeed([loanRow('new', CAR, 'loan-payment', 100000)]));
  if (otherPage !== null) {
    await go(otherPage);
    expect(await screen.findByRole('heading', { level: 1, name: 'Accounts' })).toBeVisible();
  }
  await mend();
  expect(await screen.findAllByText(SETTLED)).toHaveLength(1);
  await retry();
  expect(screen.getAllByText(SETTLED)).toHaveLength(1);
  expect(await query('SELECT id FROM entries ORDER BY id')).toEqual([
    { id: 'new' },
    { id: 'start' },
  ]);
  expect(await query('SELECT item_id FROM recently_deleted')).toEqual([{ item_id: 'old' }]);
});
