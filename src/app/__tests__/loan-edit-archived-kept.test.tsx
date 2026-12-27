/** Saves of an archived Loan that fail: what is stored, and what the person reads. */
import { readLoanRows } from '@/db/repositories/loan-rows-read';
import { getLoan } from '@/db/repositories/loans-repository';
import { restoreLoanStatements } from '@/db/repositories/loan-writes-repository';
import type { CivilDate, EntryId, LoanId } from '@/domain';
import { utcMillis } from '@/domain';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { archived, COUNT, openArchived } from './helpers/archived-loan-edit';
import { CHANGED } from './helpers/loan-edit-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

it('the edit waits, and the Loan is restored meanwhile: the restored plan stays, CHANGED is said once', async () => {
  const app = await openArchived(archived(4));
  await app.type(COUNT, '5');
  app.refuse();
  await app.save();
  await app.close();
  const current = await getLoan({ query: app.query }, 'l1' as LoanId);
  if (current === null) throw new Error('The Loan is gone.');
  let row = 0;
  await app.meanwhile(
    restoreLoanStatements(
      { current, rows: await readLoanRows({ query: app.query }, 'l1' as LoanId) },
      { firstOn: '2027-01-05' as CivilDate, withPlan: true },
      'other',
      () => `r${String((row += 1))}` as EntryId,
      utcMillis(Date.now()),
    ),
  );
  await app.mend();
  expect(await app.stored()).toMatchObject({
    waits: [25000, 25000, 25000, 25000],
    total: 4,
    remembered: null,
    archived: 0,
  });
  expect(app.said()).toEqual([CHANGED('Car loan')]);
  expect(app.unsaved()).toBe(0);
});

it('the answer is lost and the edit is sent again: stored once, and Restore makes one set', async () => {
  const app = await openArchived(archived(4));
  await app.type(COUNT, '5');
  app.loseAnswer();
  await app.save();
  await app.mend();
  expect(await app.stored()).toEqual({
    waits: [],
    total: 5,
    remembered: 5,
    payment: 20000,
    archived: 1,
  });
  expect(app.said().filter((text) => text.startsWith('Couldn'))).toEqual([]);
  expect(app.unsaved()).toBe(0);
  expect(await app.restore()).toBe(true);
  expect(await app.waiting()).toEqual([20000, 20000, 20000, 20000, 20000]);
});
