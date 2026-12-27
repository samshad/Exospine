import {
  accountStatement,
  categorySeed,
  entrySeed,
  testAccount,
  testCategory,
  testEntry,
  testTransfer,
} from '@/db/testing';
import type { Statement } from '@/db';
import type { AccountId, CategoryId, CivilDate, CurrencyCode, EntryId, MinorUnits } from '@/domain';
import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { openSchedule, startClock } from './helpers/schedule-app';
import { HALF, TOO_LARGE } from './helpers/too-large-data';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const day = (value: string) => value as CivilDate;
type Over = Parameters<typeof testEntry>[0];
/** A waiting Series row: monthly Repeating unless `over` says otherwise (a due Subscription auto-pays at open). */
const series = (id: string, title: string, dueOn: string, over: Over = {}) =>
  testEntry({
    id: id as EntryId,
    title,
    status: 'scheduled',
    scheduleKind: 'repeating',
    occurredOn: day(dueOn),
    dueOn: day(dueOn),
    repeatEvery: 1,
    repeatUnit: 'monthly',
    seriesId: `s-${id}`,
    seriesOn: day(dueOn),
    ...over,
  });
const PATH = '/entries/subscriptions';
/** Subscriptions pay themselves at open by default; off, a due one waits for the person. */
const AUTO_PAY_OFF: Statement = {
  sql: "INSERT INTO synced_settings (key, value, updated_at) VALUES ('autoPaySubscriptions', 'false', 1)",
  params: [],
};
const open = (...entries: ReturnType<typeof series>[]) =>
  openSchedule(PATH, [AUTO_PAY_OFF, ...entrySeed(entries)]);
const headerOf = (currency: string) => {
  const header = screen.getByRole('heading', { level: 2, name: currency }).closest('header');
  if (header === null) throw new Error(`no header for ${currency}`);
  return within(header);
};
const cad = async () => within(await screen.findByRole('region', { name: 'CAD' }));
const rowOf = async (title: string) =>
  (await screen.findByRole('button', { name: new RegExp(title) })).closest('li');
const inRow = async (title: string) => {
  const row = await rowOf(title);
  if (row === null) throw new Error(`no row for ${title}`);
  return within(row);
};

describe('Subscriptions page', () => {
  it('lists Subscription and Repeating rows by currency, Main Currency first, heaviest first (stories 91, 95)', async () => {
    const aud = testAccount({
      id: 'aud' as AccountId,
      name: 'AU card',
      currency: 'AUD' as CurrencyCode,
    });
    openSchedule(PATH, [
      accountStatement(aud),
      ...entrySeed([
        series('a', 'Gym', '2026-12-20', {
          amount: 3000 as MinorUnits,
          scheduleKind: 'subscription',
        }),
        series('b', 'Rent', '2026-12-20', { amount: 100000 as MinorUnits }),
        series('c', 'Cloud', '2026-12-20', {
          amount: 500 as MinorUnits,
          accountId: aud.id,
          currency: 'AUD' as CurrencyCode,
        }),
        series('d', 'Phone', '2026-12-20', { amount: 4000 as MinorUnits }),
        series('u', 'One-off tax', '2026-12-20', {
          scheduleKind: 'upcoming',
          repeatEvery: null,
          repeatUnit: null,
        }),
      ]),
    ]);
    await cad();
    expect(
      screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent),
    ).toEqual(['CAD', 'AUD']);
    const rows = (await cad()).getAllByRole('listitem').map((li) => li.textContent);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toContain('Rent');
    expect(rows[1]).toContain('Phone');
    expect(rows[2]).toContain('Gym');
    expect(screen.queryByText(/One-off tax/)).toBeNull();
  });

  it('shows title, amount, "every N unit", the monthly figure and the next due date on a row (story 95)', async () => {
    open(
      series('a', 'Gym', '2026-12-20', {
        amount: 1000 as MinorUnits,
        repeatEvery: 2,
        repeatUnit: 'weekly',
      }),
    );
    const row = await inRow('Gym');
    expect(row.getByText('Every 2 weeks')).toBeVisible();
    // 1000 every 2 weeks = 1000 x 52 / 2 / 12 = 2166.67 a month.
    expect(row.getByText(/21\.67 CAD a month/)).toBeVisible();
    expect(row.getByText('Next due Dec 20, 2026')).toBeVisible();
    expect(row.getByText(/10\.00/)).toBeVisible();
  });

  it('heads each currency with the monthly and the next-12-months totals (story 92)', async () => {
    open(
      series('a', 'Rent', '2026-12-20', { amount: 100000 as MinorUnits }),
      series('b', 'Phone', '2026-12-25', { amount: 4000 as MinorUnits }),
    );
    const region = await cad();
    // 1000.00 + 40.00 a month; 12 charges each fall inside Dec 12, 2026 to Dec 11, 2027.
    expect(await region.findByText(/1,040\.00 CAD a month/)).toBeVisible();
    expect(region.getByText(/12,480\.00 CAD in the next 12 months/)).toBeVisible();
  });

  it('adds the real dates of the next 12 months, end date included, not 12 x the month (story 94)', async () => {
    open(
      series('a', 'Course', '2026-12-20', {
        amount: 10000 as MinorUnits,
        repeatEndOn: day('2027-02-28'),
      }),
      series('b', 'Gym', '2026-12-12', {
        amount: 1000 as MinorUnits,
        repeatUnit: 'weekly',
        scheduleKind: 'repeating',
      }),
    );
    const region = await cad();
    // Course: Dec 20, Jan 20, Feb 20 = 3 x 100.00. Gym: weekly from today, 53 dates to Dec 11, 2027 = 530.00.
    expect(await region.findByText(/830\.00 CAD in the next 12 months/)).toBeVisible();
  });

  it('counts an overdue stored one for nothing but the dates still to come (story 94)', async () => {
    open(series('a', 'Phone', '2026-12-01', { amount: 4000 as MinorUnits }));
    const region = await cad();
    // Dec 1 is past; Jan 1 to Dec 1, 2027 are 12 dates inside the window.
    expect(await region.findByText(/480\.00 CAD in the next 12 months/)).toBeVisible();
  });

  it('shows "Pay" only when due today or earlier, and "Skip" always (story 96)', async () => {
    open(
      series('a', 'Phone', '2026-12-12'),
      series('b', 'Gym', '2026-12-20'),
      series('c', 'Pay slip', '2026-12-12', { direction: 'inflow' }),
      series('d', 'Bonus', '2026-12-30', { direction: 'inflow' }),
    );
    const names = (row: Awaited<ReturnType<typeof inRow>>) =>
      row.getAllByRole('button').map((button) => button.textContent);
    expect(names(await inRow('Phone'))).toContain('Pay');
    expect(names(await inRow('Gym'))).not.toContain('Pay');
    expect(names(await inRow('Gym'))).toContain('Skip');
    expect(names(await inRow('Pay slip'))).toContain('Receive');
    expect(names(await inRow('Bonus'))).not.toContain('Receive');
    expect(names(await inRow('Bonus'))).toContain('Skip');
  });

  it('pays a row and skips a row, each with Undo (story 96)', async () => {
    const { user, rows } = open(
      series('a', 'Phone', '2026-12-12'),
      series('b', 'Gym', '2026-12-20'),
    );
    await user.click(await (await inRow('Phone')).findByRole('button', { name: 'Pay' }));
    expect(await screen.findByText('Marked paid.')).toBeVisible();
    await user.click(await (await inRow('Gym')).findByRole('button', { name: 'Skip' }));
    expect(await screen.findByText('Skipped.')).toBeVisible();
    await waitFor(async () => {
      const stored = await rows();
      expect(stored.find((row) => row.id === 'a')).toMatchObject({ status: 'posted' });
      expect(stored.find((row) => row.id === 'b')).toMatchObject({ status: 'skipped' });
    });
  });

  it('"Pay Subscriptions" pays every due Subscription and Repeating row, with Undo (story 97)', async () => {
    const { user, rows } = open(
      series('a', 'Phone', '2026-12-10', { scheduleKind: 'subscription' }),
      series('b', 'Gym', '2026-12-12'),
      series('c', 'Cloud', '2026-12-20'),
      series('u', 'Tax', '2026-12-10', {
        scheduleKind: 'upcoming',
        repeatEvery: null,
        repeatUnit: null,
      }),
    );
    const button = await screen.findByRole('button', { name: 'Pay Subscriptions' });
    await waitFor(() => {
      expect(button).toBeEnabled();
    });
    await user.click(button);
    expect(await screen.findByText('Paid 2 entries.')).toBeVisible();
    await waitFor(async () => {
      const stored = await rows();
      const status = (id: string) => stored.find((row) => row.id === id)?.status;
      expect([status('a'), status('b'), status('c'), status('u')]).toEqual([
        'posted',
        'posted',
        'scheduled',
        'scheduled',
      ]);
    });
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(await screen.findByText('Undid 2.')).toBeVisible();
  });

  it('starts one write for a fast second tap on "Pay Subscriptions" (story 97)', async () => {
    const { rows } = open(
      series('a', 'Phone', '2026-12-10', { scheduleKind: 'subscription' }),
      series('b', 'Gym', '2026-12-12'),
    );
    const button = await screen.findByRole('button', { name: 'Pay Subscriptions' });
    await waitFor(() => {
      expect(button).toBeEnabled();
    });
    // Two taps in the same instant, before the first write can finish.
    act(() => {
      button.click();
      button.click();
    });
    // The button is disabled while the write runs.
    expect(button).toBeDisabled();
    expect(await screen.findByText('Paid 2 entries.')).toBeVisible();
    await waitFor(async () => {
      expect((await rows()).filter((row) => row.status === 'posted')).toHaveLength(2);
    });
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(screen.queryByText(/Paid 0 entries/)).toBeNull();
  });

  it('disables "Pay Subscriptions" when none is due (story 97)', async () => {
    open(series('a', 'Cloud', '2026-12-20'));
    await screen.findByRole('button', { name: /Cloud/ });
    expect(await screen.findByRole('button', { name: 'Pay Subscriptions' })).toBeDisabled();
  });

  it('says what is missing when there are none (story 98)', async () => {
    openSchedule(PATH);
    expect(await screen.findByText('No subscriptions or repeating entries yet.')).toBeVisible();
  });

  it('reads "Too large to show" for a total too large to count (story 99)', async () => {
    open(
      series('a', 'Big one', '2026-12-20', { amount: HALF }),
      series('b', 'Big two', '2026-12-20', { amount: HALF }),
    );
    const region = await cad();
    expect(await region.findAllByText(TOO_LARGE)).toHaveLength(2);
  });

  it('keeps income Series on their own Income line, out of the headline totals (story 100)', async () => {
    open(
      series('a', 'Rent', '2026-12-20', { amount: 100000 as MinorUnits }),
      series('b', 'Pay cheque', '2026-12-20', {
        amount: 300000 as MinorUnits,
        direction: 'inflow',
      }),
    );
    const region = await cad();
    expect(await headerOf('CAD').findByText(/1,000\.00 CAD a month/)).toBeVisible();
    expect(headerOf('CAD').getByText(/12,000\.00 CAD in the next 12 months/)).toBeVisible();
    const income = within(region.getByRole('region', { name: 'CAD Income' }));
    expect(income.getByText('Income')).toBeVisible();
    // The Income line's total and the row's own monthly figure.
    expect(income.getAllByText(/3,000\.00 CAD a month/)).toHaveLength(2);
    expect(income.getByText(/Pay cheque/)).toBeVisible();
    expect(income.queryByText(/Rent/)).toBeNull();
  });

  it('lists a Transfer among the costs with "Pay", out of the headline totals and the Income line (story 100)', async () => {
    const savings = testAccount({ id: 'savings' as AccountId, name: 'Savings' });
    const halves = testTransfer('t', 'default' as AccountId, savings.id, {
      status: 'scheduled',
      scheduleKind: 'repeating',
      occurredOn: day('2026-12-12'),
      dueOn: day('2026-12-12'),
      repeatEvery: 1,
      repeatUnit: 'monthly',
      seriesOn: day('2026-12-12'),
      amount: 50000 as MinorUnits,
    });
    openSchedule(PATH, [
      AUTO_PAY_OFF,
      accountStatement(savings),
      ...entrySeed([
        series('a', 'Rent', '2026-12-20', { amount: 100000 as MinorUnits }),
        series('b', 'Pay cheque', '2026-12-20', {
          amount: 300000 as MinorUnits,
          direction: 'inflow',
        }),
        ...halves,
      ]),
    ]);
    const region = await cad();
    const transfer = await inRow('Transfer');
    expect(transfer.getByRole('button', { name: 'Pay' })).toBeVisible();
    expect(await headerOf('CAD').findByText(/1,000\.00 CAD a month/)).toBeVisible();
    expect(headerOf('CAD').getByText(/12,000\.00 CAD in the next 12 months/)).toBeVisible();
    const income = within(region.getByRole('region', { name: 'CAD Income' }));
    expect(income.getAllByText(/3,000\.00 CAD a month/)).toHaveLength(2);
    expect(income.queryByText(/Transfer/)).toBeNull();
  });

  it('marks a row an archived Category blocks, and shows a Closed Account row with no actions (story 73)', async () => {
    const archived = testCategory({ id: 'arch' as CategoryId, name: 'Arch', isArchived: true });
    const closed = testAccount({ id: 'old' as AccountId, name: 'Old', isClosed: true });
    openSchedule(PATH, [
      accountStatement(closed),
      ...categorySeed([archived]),
      ...entrySeed([
        series('a', 'Arch bill', '2026-12-12', { categoryId: archived.id }),
        series('b', 'Old bill', '2026-12-12', { accountId: closed.id }),
      ]),
    ]);
    expect(await screen.findByText('Archived category')).toBeVisible();
    const old = await inRow('Old bill');
    expect(old.queryByRole('button', { name: 'Pay' })).toBeNull();
    expect(old.queryByRole('button', { name: 'Skip' })).toBeNull();
    const blocked = await inRow('Arch bill');
    expect(blocked.getByRole('button', { name: 'Skip' })).toBeVisible();
  });
});
