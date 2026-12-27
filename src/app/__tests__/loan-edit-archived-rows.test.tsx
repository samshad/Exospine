/**
 * The scheduled payments that an archived Flexible Loan still holds: an edit removes them where the
 * same edit of an open Loan replaces them, and leaves them everywhere else.
 */
import type { Statement } from '@/db';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { COUNT, FLEXIBLE, openArchived } from './helpers/archived-loan-edit';
import { installmentLoanSeed } from './helpers/installment-seed';
import { paid } from './helpers/loan-edit-app';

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

/**
 * The Flexible Loan `l1` of 1,000.00 with four payments of 250.00 scheduled from 1 Dec 2026, the
 * first due date that the form offers.
 */
const holding = (isArchived: 0 | 1): Statement[] => [
  ...installmentLoanSeed(),
  {
    sql: `UPDATE entries SET occurred_on = substr(occurred_on, 1, 8) || '01',
      due_on = substr(due_on, 1, 8) || '01' WHERE loan_id = 'l1' AND status = 'scheduled'`,
  },
  {
    sql: `UPDATE loans SET is_archived = ?, archived_installment_count = NULL${FLEXIBLE}
      WHERE id = 'l1'`,
    params: [isArchived],
  },
];
const FOUR = [25000, 25000, 25000, 25000];
const FIVE = [20000, 20000, 20000, 20000, 20000];

/** Opens the archived Loan and saves it with a plan of `count` payments. */
async function turnedInstallments(count: string) {
  const app = await openArchived(holding(1));
  await app.plan('Installments');
  await app.type(COUNT, count);
  await app.save();
  return app;
}

describe('an archived Flexible Loan with scheduled payments, turned to Installments', () => {
  it('holds none of them, and Restore with the plan makes one set of what is left', async () => {
    const app = await turnedInstallments('5');
    expect(await app.stored()).toEqual({
      waits: [],
      total: 5,
      remembered: 5,
      payment: 20000,
      archived: 1,
    });
    expect(await app.restore()).toBe(true);
    expect(await app.waiting()).toEqual(FIVE);
  });

  it('Restore without the plan: Flexible, and nothing waits', async () => {
    const app = await turnedInstallments('5');
    expect(await app.restore('Restore without plan')).toBe(true);
    expect(await app.stored()).toMatchObject({ waits: [], total: null, remembered: null });
  });

  it('a plan equal to what is scheduled: still one set after Restore', async () => {
    const app = await turnedInstallments('4');
    expect(await app.restore()).toBe(true);
    expect(await app.waiting()).toEqual(FOUR);
  });

  it('that equal plan, then Restore without it: Flexible, and nothing waits', async () => {
    const app = await turnedInstallments('4');
    expect(await app.restore('Restore without plan')).toBe(true);
    expect(await app.stored()).toMatchObject({
      waits: [],
      total: null,
      remembered: null,
      archived: 0,
    });
  });

  it('nothing is left to plan: saved with no rows, and Restore with the plan is Flexible', async () => {
    const app = await openArchived([...holding(1), ...paid(100000)]);
    await app.plan('Installments');
    await app.type(COUNT, '5');
    await app.save();
    expect(await app.stored()).toMatchObject({ waits: [], total: 5, remembered: 4, archived: 1 });
    expect(await app.restore()).toBe(true);
    expect(await app.stored()).toMatchObject({
      waits: [],
      total: null,
      remembered: null,
      archived: 0,
    });
  });
});

it('only the name of an archived Installments Loan with rows from before S1: removes none', async () => {
  const app = await openArchived([
    ...installmentLoanSeed(),
    {
      sql: `UPDATE loans SET is_archived = 1, is_pinned = 0, archived_installment_count = 4
        WHERE id = 'l1'`,
    },
  ]);
  await app.type('Loan name', 'Auto');
  await app.save();
  expect(await app.stored()).toMatchObject({ waits: FOUR, total: 4, remembered: 4, archived: 1 });
  expect(await app.query('SELECT id FROM delete_markers')).toEqual([]);
  expect(await app.query("SELECT name FROM loans WHERE id = 'l1'")).toEqual([{ name: 'Auto' }]);
});

it('only the name of that Loan: keeps its scheduled payments, and they carry the new name', async () => {
  const app = await openArchived(holding(1));
  await app.type('Loan name', 'Auto');
  await app.save();
  expect(await app.stored()).toMatchObject({ waits: FOUR, remembered: null, archived: 1 });
  expect(await app.query("SELECT DISTINCT title FROM entries WHERE status = 'scheduled'")).toEqual([
    { title: 'Auto' },
  ]);
});

it('the same Loan while open: its scheduled payments are replaced by the plan', async () => {
  const app = await openArchived(holding(0));
  await app.plan('Installments');
  await app.type(COUNT, '5');
  await app.save();
  expect(await app.stored()).toMatchObject({ waits: FIVE, total: 5, remembered: null });
});
