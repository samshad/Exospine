/**
 * A kept Auto-pay save that is held back for a changed amount or day says nothing, and each half of
 * a Transfer waits for the other (#737).
 */
import { createAccountStatements } from '@/db/repositories/accounts-repository';
import { testTransfer } from '@/db/testing';
import { binAccount } from '@/db/testing/bin-fixture';
import { type AccountId, DEFAULT_ACCOUNT_ID, utcMillis } from '@/domain';
import { act, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { openWithKeptRun, row, stored, sub, waiting } from './helpers/auto-pay-kept';
import { startClock } from './helpers/schedule-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const saidNothing = () => {
  expect(screen.queryByText(/Paid \d+ scheduled/)).not.toBeInTheDocument();
  expect(screen.queryByText(/\bgone\b|recorded/)).not.toBeInTheDocument();
};

it.each([
  ['amount', 'amount = 7777'],
  ['day', "due_on = '2027-01-05', occurred_on = '2027-01-05'"],
])('says nothing when a kept save is held back for the %s', async (_, set) => {
  const app = await openWithKeptRun([sub()]);
  await app.meanwhile([
    { sql: `UPDATE entries SET ${set}, updated_at = updated_at + 1 WHERE id = 'u1'`, params: [] },
  ]);
  const changed = await stored(app);
  app.work();
  await app.retry();
  expect(app.unsaved()).toBe(0);
  expect(await stored(app)).toEqual(changed);
  saidNothing();
});

const transfer = () => {
  const { id: _id, ...fields } = sub();
  const shared = { ...fields, kind: 'transfer' as const, categoryId: null };
  return testTransfer('t', DEFAULT_ACCOUNT_ID, 'sav' as AccountId, shared);
};

it('leaves a changed Transfer waiting, and the next run pays both halves the new amount', async () => {
  const app = await openWithKeptRun(transfer(), [
    ...createAccountStatements(binAccount('sav'), null, utcMillis(1)),
  ]);
  // The editor saves both halves at once; one alone is refused when it is written.
  await app.meanwhile([
    { sql: 'UPDATE entries SET amount = 7777, updated_at = updated_at + 1', params: [] },
  ]);
  const changed = await stored(app);
  expect(changed).toHaveLength(2);
  app.work();
  await app.retry();
  expect(app.unsaved()).toBe(0);
  expect(await stored(app)).toEqual(changed);
  saidNothing();

  vi.setSystemTime(new Date('2026-12-13T15:00:00Z'));
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await app.settle();
  expect(await stored(app)).toEqual(
    [
      row('posted', '2026-12-10', '2026-12-10', 1),
      row('posted', '2026-12-10', '2026-12-10', 1),
      waiting('2027-01-10'),
      waiting('2027-01-10'),
    ].map((one, at) => ({ ...one, amount: 7777, direction: at % 2 ? 'outflow' : 'inflow' })),
  );
});
