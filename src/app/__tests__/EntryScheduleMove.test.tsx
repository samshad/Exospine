import { entrySeed, testEntry } from '@/db/testing';
import type { CivilDate, EntryId } from '@/domain';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { closed, editor, openSchedule, setDate, startClock } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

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

async function openWaiting() {
  const app = openSchedule('/entries/w1', entrySeed([waiting]));
  const dialog = await editor('Edit entry');
  return { ...app, dialog };
}

async function moveAndSave() {
  const app = await openWaiting();
  setDate(app.dialog, '2026-12-22');
  await app.user.click(within(app.dialog).getByRole('button', { name: 'Save' }));
  const ask = await screen.findByRole('dialog', { name: 'Move which ones?' });
  return { ...app, ask };
}

describe('Move which ones?', () => {
  it('is not asked when only the amount changes, and the Save writes the edit (story 25)', async () => {
    const { user, dialog, rows } = await openWaiting();
    const amount = within(dialog).getByLabelText('Amount');
    await user.clear(amount);
    await user.type(amount, '20');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await closed('Edit entry');
    expect(screen.queryByRole('dialog', { name: 'Move which ones?' })).toBeNull();
    // The next occurrence is made from this row, so later ones follow the new amount.
    expect(await rows()).toMatchObject([
      { id: 'w1', amount: 2000, due_on: '2026-12-20', status: 'scheduled' },
    ]);
  });

  it('asks with the two answers and Go back, focused on Go back (story 27, 30)', async () => {
    const { ask } = await moveAndSave();
    expect(within(ask).getByText('This entry repeats.')).toBeVisible();
    expect(within(ask).getByRole('button', { name: 'Only this one' })).toBeVisible();
    expect(within(ask).getByRole('button', { name: 'This and later ones' })).toBeVisible();
    expect(within(ask).getByRole('button', { name: 'Go back' })).toHaveFocus();
  });

  it('Only this one moves this date and keeps the Series dates (story 27)', async () => {
    const { user, ask, rows } = await moveAndSave();
    await user.click(within(ask).getByRole('button', { name: 'Only this one' }));
    await closed('Edit entry');
    expect(await rows()).toMatchObject([
      { id: 'w1', due_on: '2026-12-22', occurred_on: '2026-12-22', series_on: '2026-12-20' },
    ]);
  });

  it('This and later ones moves this date and the Series with it (story 27)', async () => {
    const { user, ask, rows } = await moveAndSave();
    await user.click(within(ask).getByRole('button', { name: 'This and later ones' }));
    await closed('Edit entry');
    expect(await rows()).toMatchObject([
      { id: 'w1', due_on: '2026-12-22', series_on: '2026-12-22' },
    ]);
  });

  it('Go back writes nothing and keeps every edit (story 30)', async () => {
    const { user, dialog, ask, rows } = await moveAndSave();
    await user.click(within(ask).getByRole('button', { name: 'Go back' }));
    await vi.waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Move which ones?' })).toBeNull();
    });
    expect(screen.getByRole('dialog', { name: 'Edit entry' })).toBeVisible();
    expect(within(dialog).getByLabelText('Pick a date')).toHaveValue('2026-12-22');
    expect(await rows()).toMatchObject([{ due_on: '2026-12-20' }]);
  });

  it('closing the question with Escape writes nothing and keeps every edit (story 30)', async () => {
    const { user, dialog, rows } = await moveAndSave();
    await user.keyboard('{Escape}');
    await vi.waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Move which ones?' })).toBeNull();
    });
    expect(screen.getByRole('dialog', { name: 'Edit entry' })).toBeVisible();
    expect(within(dialog).getByLabelText('Pick a date')).toHaveValue('2026-12-22');
    expect(await rows()).toMatchObject([{ due_on: '2026-12-20' }]);
  });

  it('does not ask when the repeat changes with the date: the Series restarts there (story 31)', async () => {
    const { user, dialog, rows } = await openWaiting();
    setDate(dialog, '2026-12-22');
    const every = within(dialog).getByLabelText('Every');
    await user.clear(every);
    await user.type(every, '2');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await closed('Edit entry');
    expect(await rows()).toMatchObject([
      { id: 'w1', due_on: '2026-12-22', series_on: '2026-12-22', repeat_every: 2 },
    ]);
  });

  it('a deleted waiting Entry goes to Recently Deleted (story 32)', async () => {
    const { user, dialog, rows } = await openWaiting();
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Entry deleted')).toBeVisible();
    expect(await rows()).toEqual([]);
  });
});
