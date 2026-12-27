import { accountStatement, entrySeed, testAccount, testEntry } from '@/db/testing';
import type { AccountId, CivilDate, EntryId } from '@/domain';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  chooseSchedule,
  closed,
  editor,
  fillEntry,
  openSchedule,
  setDate,
  startClock,
} from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const radios = (dialog: HTMLElement) =>
  within(within(dialog).getByRole('radiogroup', { name: 'Schedule' }))
    .getAllByRole('radio')
    .map((radio) => radio.textContent);

async function newEntry() {
  const app = openSchedule('/entries/new');
  const dialog = await editor('New entry');
  return { ...app, dialog };
}

describe('Schedule section on a new Entry', () => {
  it('offers None, Upcoming, Repeating and Subscription, starting on None (stories 1, 2)', async () => {
    const { dialog } = await newEntry();
    expect(radios(dialog)).toEqual(['None', 'Upcoming', 'Repeating', 'Subscription']);
    const none = within(dialog).getByRole('radio', { name: 'None' });
    expect(none).toHaveAttribute('aria-checked', 'true');
    expect(within(dialog).queryByLabelText('Every')).toBeNull();
  });

  it('saves an Upcoming Entry as waiting on its date, with the future note (story 3)', async () => {
    const { user, dialog, rows } = await newEntry();
    await fillEntry(user, dialog);
    await chooseSchedule(user, dialog, 'Upcoming');
    expect(await within(dialog).findByText('This date is in the future.')).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await closed('New entry');
    expect(await rows()).toMatchObject([
      {
        status: 'scheduled',
        occurred_on: '2026-12-13',
        due_on: '2026-12-13',
        schedule_kind: 'upcoming',
      },
    ]);
  });

  it('shows Every, the unit, the end date button and a preview for a Series (stories 6, 9)', async () => {
    const { user, dialog } = await newEntry();
    await chooseSchedule(user, dialog, 'Repeating');
    expect(within(dialog).getByLabelText('Every')).toHaveValue('1');
    expect(within(dialog).getByRole('radiogroup', { name: 'Unit' })).toBeVisible();
    expect(within(dialog).getByText('Every 1 month from Dec 12, 2026')).toBeVisible();
    const end = within(dialog).getByRole('button', { name: 'No end date' });
    expect(within(dialog).queryByRole('button', { name: 'Clear end date' })).toBeNull();
    await user.click(end);
    const group = within(dialog).getByRole('group', { name: 'End date' });
    await user.click(within(group).getByRole('button', { name: 'Today' }));
    expect(within(dialog).getByRole('button', { name: /^Ends / })).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'Clear end date' }));
    expect(within(dialog).getByRole('button', { name: 'No end date' })).toBeVisible();
  });

  it('saves a Repeating Entry dated today as paid with its next one waiting (stories 6, 9)', async () => {
    const { user, dialog, rows } = await newEntry();
    await fillEntry(user, dialog);
    await chooseSchedule(user, dialog, 'Repeating');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await closed('New entry');
    const saved = await rows();
    expect(saved).toHaveLength(2);
    expect(saved[0]).toMatchObject({
      status: 'posted',
      occurred_on: '2026-12-12',
      schedule_kind: 'repeating',
      repeat_every: 1,
      repeat_unit: 'monthly',
      next_occurrence_created: 1,
    });
    expect(saved[1]).toMatchObject({
      status: 'scheduled',
      due_on: '2027-01-12',
      series_id: saved[0]?.series_id,
    });
  });

  it('refuses a bad Every and puts focus on the first error (story 16)', async () => {
    const { user, dialog } = await newEntry();
    await chooseSchedule(user, dialog, 'Repeating');
    await user.clear(within(dialog).getByLabelText('Every'));
    await user.type(within(dialog).getByLabelText('Every'), '0');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Enter a repeat length of 1 or more',
    );
    expect(screen.getByRole('dialog', { name: 'New entry' })).toBeVisible();
    expect(within(dialog).getByLabelText('Amount')).toHaveFocus();
  });

  it('puts focus on the Schedule when it holds the only error (story 16)', async () => {
    const { user, dialog } = await newEntry();
    await fillEntry(user, dialog);
    await chooseSchedule(user, dialog, 'Repeating');
    await user.clear(within(dialog).getByLabelText('Every'));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Enter a repeat length of 1 or more',
    );
    expect(dialog.querySelector('#entry-schedule')).toHaveFocus();
  });

  it('keeps the day it opened on for the Upcoming check across midnight (story 22)', async () => {
    const { user, dialog, rows } = await newEntry();
    await fillEntry(user, dialog);
    await chooseSchedule(user, dialog, 'Upcoming');
    vi.setSystemTime(new Date('2026-12-13T15:00:00Z'));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await closed('New entry');
    expect(await rows()).toMatchObject([{ status: 'scheduled', due_on: '2026-12-13' }]);
  });

  it('asks Discard changes? after a Schedule change alone (story 17)', async () => {
    const { user, dialog } = await newEntry();
    await chooseSchedule(user, dialog, 'Subscription');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByRole('dialog', { name: 'Discard changes?' })).toBeVisible();
  });

  it('Save & add another starts the next one on None (story 18)', async () => {
    const { user, dialog, rows } = await newEntry();
    await fillEntry(user, dialog);
    await chooseSchedule(user, dialog, 'Upcoming');
    await user.click(within(dialog).getByRole('button', { name: 'Save & add another' }));
    await vi.waitFor(() => {
      expect(within(dialog).getByLabelText('Amount')).toHaveValue('');
    });
    expect(within(dialog).getByRole('radio', { name: 'None' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(await rows()).toHaveLength(1);
  });

  it('carries the Schedule across Entry and Transfer and back (stories 15, 19)', async () => {
    const { user, dialog } = await newEntry();
    await chooseSchedule(user, dialog, 'Subscription');
    await user.click(within(dialog).getByRole('tab', { name: 'Transfer' }));
    const transfer = await screen.findByRole('dialog', { name: 'New entry' });
    const there = await within(transfer).findByRole('radiogroup', { name: 'Schedule' });
    expect(within(there).getByRole('radio', { name: 'Subscription' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await user.click(within(transfer).getByRole('tab', { name: 'Expense' }));
    const back = await screen.findByRole('dialog', { name: 'New entry' });
    const again = await within(back).findByRole('radiogroup', { name: 'Schedule' });
    expect(within(again).getByRole('radio', { name: 'Subscription' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });
});

describe('Schedule section on a Transfer', () => {
  async function newTransfer() {
    const savings = accountStatement(testAccount({ id: 'acct-sav' as AccountId, name: 'Savings' }));
    const app = openSchedule('/entries/new?mode=transfer', [savings]);
    const dialog = await editor('New entry');
    await app.user.type(within(dialog).getByLabelText('Amount'), '25');
    await app.user.click(screen.getByRole('combobox', { name: 'To' }));
    await app.user.click(await screen.findByRole('option', { name: 'Savings · CAD' }));
    return { ...app, dialog };
  }

  it('saves an Upcoming Transfer with both halves waiting (story 15)', async () => {
    const { user, dialog, rows } = await newTransfer();
    await chooseSchedule(user, dialog, 'Upcoming');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await closed('New entry');
    const saved = await rows();
    expect(saved).toHaveLength(2);
    for (const row of saved)
      expect(row).toMatchObject({ status: 'scheduled', due_on: '2026-12-13' });
    expect(saved[0]?.transfer_group).toBe(saved[1]?.transfer_group);
  });

  it('saves a Repeating Transfer dated today as paid with both next halves waiting (story 15)', async () => {
    const { user, dialog, rows } = await newTransfer();
    await chooseSchedule(user, dialog, 'Repeating');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await closed('New entry');
    const saved = await rows();
    expect(saved).toHaveLength(4);
    for (const row of saved.slice(0, 2))
      expect(row).toMatchObject({ status: 'posted', next_occurrence_created: 1 });
    for (const row of saved.slice(2))
      expect(row).toMatchObject({ status: 'scheduled', due_on: '2027-01-12', amount: 2500 });
    expect(saved[2]?.transfer_group).toBe(saved[3]?.transfer_group);
    expect(saved[2]?.transfer_group).not.toBe(saved[0]?.transfer_group);
  });

  it('saves a Transfer with no Schedule under a date in the future (#663)', async () => {
    const { user, dialog, rows } = await newTransfer();
    setDate(dialog, '2026-12-20');
    expect(within(dialog).getByText('This date is in the future.')).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await closed('New entry');
    const saved = await rows();
    expect(saved).toHaveLength(2);
    for (const row of saved)
      expect(row).toMatchObject({ status: 'posted', occurred_on: '2026-12-20', amount: 2500 });
    expect(saved[0]?.transfer_group).toBe(saved[1]?.transfer_group);
  });

  it('keeps the day it opened on across midnight: dated tomorrow, it waits (story 22)', async () => {
    const { user, dialog, rows } = await newTransfer();
    await chooseSchedule(user, dialog, 'Repeating');
    setDate(dialog, '2026-12-13');
    vi.setSystemTime(new Date('2026-12-14T15:00:00Z'));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await closed('New entry');
    const saved = await rows();
    expect(saved).toHaveLength(2);
    for (const row of saved)
      expect(row).toMatchObject({ status: 'scheduled', due_on: '2026-12-13' });
  });
});

describe('Schedule section on a stored Entry', () => {
  const waiting = testEntry({
    id: 'w1' as EntryId,
    title: 'Rent',
    status: 'scheduled',
    occurredOn: '2026-12-20' as CivilDate,
    dueOn: '2026-12-20' as CivilDate,
    scheduleKind: 'repeating',
    repeatEvery: 1,
    repeatUnit: 'monthly',
    seriesId: 's1',
    seriesOn: '2026-12-20' as CivilDate,
  });
  const paid = testEntry({
    id: 'p1' as EntryId,
    title: 'Rent',
    occurredOn: '2026-12-01' as CivilDate,
    dueOn: '2026-11-20' as CivilDate,
    scheduleKind: 'repeating',
    repeatEvery: 1,
    repeatUnit: 'monthly',
    seriesId: 's1',
    seriesOn: '2026-10-20' as CivilDate,
  });

  it('shows no Schedule section on a paid occurrence and keeps its Due Date on a title edit (stories 21)', async () => {
    const { user, rows } = openSchedule('/entries/p1', entrySeed([paid]));
    const dialog = await editor('Edit entry');
    expect(within(dialog).queryByRole('radiogroup', { name: 'Schedule' })).toBeNull();
    const title = within(dialog).getByLabelText(/Title/);
    await user.type(title, ' May');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await closed('Edit entry');
    expect(await rows()).toMatchObject([
      { title: 'Rent May', due_on: '2026-11-20', schedule_kind: 'repeating', series_id: 's1' },
    ]);
  });

  it('opens a waiting Entry with its kind and without None (stories 23, 24)', async () => {
    const { dialog } = await (async () => {
      const app = openSchedule('/entries/w1', entrySeed([waiting]));
      return { ...app, dialog: await editor('Edit entry') };
    })();
    expect(radios(dialog)).toEqual(['Upcoming', 'Repeating', 'Subscription']);
    expect(within(dialog).getByRole('radio', { name: 'Repeating' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });

  it('gives a waiting Upcoming its Series when it becomes Repeating (stories 11, 24)', async () => {
    const upcoming = {
      ...waiting,
      scheduleKind: 'upcoming' as const,
      repeatEvery: null,
      repeatUnit: null,
      seriesId: null,
      seriesOn: null,
    };
    const { user, rows } = openSchedule('/entries/w1', entrySeed([upcoming]));
    const dialog = await editor('Edit entry');
    await chooseSchedule(user, dialog, 'Repeating');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await closed('Edit entry');
    expect(await rows()).toMatchObject([
      { id: 'w1', status: 'scheduled', schedule_kind: 'repeating', series_id: 'w1' },
    ]);
  });

  it('switching a waiting Series to Upcoming ends it after this one (story 24)', async () => {
    const { user, rows } = openSchedule('/entries/w1', entrySeed([waiting]));
    const dialog = await editor('Edit entry');
    await chooseSchedule(user, dialog, 'Upcoming');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await closed('Edit entry');
    expect(await rows()).toMatchObject([
      { status: 'scheduled', schedule_kind: 'upcoming', repeat_every: null },
    ]);
  });
});

describe('Add Scheduled', () => {
  it('opens on Upcoming and tomorrow, and Cancel asks nothing (story 63)', async () => {
    const { user } = openSchedule('/entries/new?schedule=upcoming');
    const dialog = await editor('New entry');
    expect(within(dialog).getByRole('radio', { name: 'Upcoming' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(within(dialog).getByText('This date is in the future.')).toBeVisible();
    const date = within(dialog).getByRole('group', { name: 'Date' });
    expect(within(date).getByLabelText('Pick a date')).toHaveValue('2026-12-13');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await closed('New entry');
    expect(screen.queryByRole('dialog', { name: 'Discard changes?' })).toBeNull();
  });

  it('opens a new Entry on a chosen date from the Calendar', async () => {
    openSchedule('/entries/new?date=2026-12-25');
    const dialog = await editor('New entry');
    const group = within(dialog).getByRole('group', { name: 'Date' });
    expect(within(group).getByLabelText('Pick a date')).toHaveValue('2026-12-25');
  });
});
