import { accountStatement, entrySeed, testAccount, testEntry, testTransfer } from '@/db/testing';
import type { AccountId, CivilDate, EntryId } from '@/domain';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { closed, editor, openSchedule, setDate, startClock } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const series = {
  status: 'scheduled' as const,
  scheduleKind: 'subscription' as const,
  repeatEvery: 2,
  repeatUnit: 'weekly' as const,
  repeatEndOn: '2027-06-30' as CivilDate,
  seriesId: 's1',
};

const checked = (dialog: HTMLElement, name: string) =>
  within(dialog).getByRole('radio', { name }).getAttribute('aria-checked');

describe('Duplicate a waiting Entry', () => {
  it('keeps the kind, repeat and end date, dated on the Due Date when it is ahead (story 54)', async () => {
    const source = testEntry({
      ...series,
      id: 'w1' as EntryId,
      title: 'Gym',
      occurredOn: '2026-12-20' as CivilDate,
      dueOn: '2026-12-20' as CivilDate,
      seriesOn: '2026-12-20' as CivilDate,
    });
    const { user, rows } = openSchedule('/entries/w1', entrySeed([source]));
    const dialog = await editor('Edit entry');
    await user.click(within(dialog).getByRole('button', { name: 'Duplicate' }));
    const fresh = await screen.findByRole('dialog', { name: 'New entry' });
    expect(checked(fresh, 'Subscription')).toBe('true');
    expect(within(fresh).getByLabelText('Every')).toHaveValue('2');
    expect(within(fresh).getByRole('button', { name: /^Ends / })).toBeVisible();
    expect(within(fresh).getByLabelText('Pick a date')).toHaveValue('2026-12-20');
    await user.click(within(fresh).getByRole('button', { name: 'Save' }));
    await closed('New entry');
    const saved = await rows();
    expect(saved).toHaveLength(2);
    expect(saved[1]).toMatchObject({
      status: 'scheduled',
      due_on: '2026-12-20',
      schedule_kind: 'subscription',
      repeat_every: 2,
      repeat_unit: 'weekly',
      repeat_end_on: '2027-06-30',
    });
    expect(saved[1]?.series_id).not.toBe('s1');
  });

  it('dates the copy tomorrow when the Due Date is not ahead (story 54)', async () => {
    // Repeating, not Subscription: auto-pay (on for Subscriptions) would pay an overdue one at open.
    const source = testEntry({
      ...series,
      scheduleKind: 'repeating',
      id: 'w1' as EntryId,
      title: 'Gym',
      occurredOn: '2026-12-10' as CivilDate,
      dueOn: '2026-12-10' as CivilDate,
      seriesOn: '2026-12-10' as CivilDate,
    });
    const { user } = openSchedule('/entries/w1', entrySeed([source]));
    const dialog = await editor('Edit entry');
    await user.click(within(dialog).getByRole('button', { name: 'Duplicate' }));
    const fresh = await screen.findByRole('dialog', { name: 'New entry' });
    expect(within(fresh).getByLabelText('Pick a date')).toHaveValue('2026-12-13');
    expect(checked(fresh, 'Repeating')).toBe('true');
  });
});

describe('Duplicate a paid Entry', () => {
  it('starts with no schedule; made a Subscription again, it is due on the later date (#700)', async () => {
    const source = testEntry({
      ...series,
      id: 'p1' as EntryId,
      title: 'Gym',
      status: 'posted',
      occurredOn: '2026-12-05' as CivilDate,
      dueOn: '2026-12-05' as CivilDate,
    });
    const { user, rows } = openSchedule('/entries/p1', entrySeed([source]));
    const dialog = await editor('Edit entry');
    await user.click(within(dialog).getByRole('button', { name: 'Duplicate' }));
    const fresh = await screen.findByRole('dialog', { name: 'New entry' });
    expect(checked(fresh, 'Subscription')).toBe('false');
    setDate(fresh, '2027-01-31');
    await user.click(within(fresh).getByRole('radio', { name: 'Subscription' }));
    await user.click(within(fresh).getByRole('button', { name: 'Save' }));
    await closed('New entry');
    const saved = await rows();
    expect(saved).toHaveLength(2);
    expect(saved[1]).toMatchObject({
      status: 'scheduled',
      occurred_on: '2027-01-31',
      due_on: '2027-01-31',
      schedule_kind: 'subscription',
    });
  });
});

describe('Duplicate a waiting Transfer', () => {
  it('keeps the schedule on both halves with the same date rule (story 55)', async () => {
    const savings = accountStatement(testAccount({ id: 'acct-sav' as AccountId, name: 'Savings' }));
    const halves = testTransfer('g1', 'default' as AccountId, 'acct-sav' as AccountId, {
      ...series,
      title: 'Save',
      occurredOn: '2026-12-20' as CivilDate,
      dueOn: '2026-12-20' as CivilDate,
      seriesOn: '2026-12-20' as CivilDate,
    });
    const { user, rows } = openSchedule('/entries/g1-out', [savings, ...entrySeed(halves)]);
    const dialog = await editor('Edit entry');
    await user.click(within(dialog).getByRole('button', { name: 'Duplicate' }));
    const fresh = await screen.findByRole('dialog', { name: 'New entry' });
    expect(checked(fresh, 'Subscription')).toBe('true');
    expect(within(fresh).getByLabelText('Pick a date')).toHaveValue('2026-12-20');
    await user.click(within(fresh).getByRole('button', { name: 'Save' }));
    await closed('New entry');
    const saved = await rows();
    expect(saved).toHaveLength(4);
    for (const row of saved.slice(2))
      expect(row).toMatchObject({
        status: 'scheduled',
        schedule_kind: 'subscription',
        due_on: '2026-12-20',
      });
  });
});
