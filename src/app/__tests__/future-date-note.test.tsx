import { entrySeed, testEntry } from '@/db/testing';
import type { CivilDate, EntryId } from '@/domain';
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

const NOTE = 'This date is in the future.';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

async function open(path: string) {
  const app = openSchedule(path);
  const dialog = await screen.findByRole('dialog', { name: 'New entry' });
  const date = await within(dialog).findByRole('group', { name: 'Date' });
  return { ...app, dialog, date };
}

describe('The note on a date in the future', () => {
  it.each([
    ['Entry', '/entries/new'],
    ['Transfer', '/entries/new?mode=transfer'],
  ])('shows once at the Date of a new %s, with every Schedule', async (_name, path) => {
    const { user, dialog, date } = await open(path);
    expect(within(dialog).queryByText(NOTE)).toBeNull();
    setDate(dialog, '2026-12-20');
    const schedule = within(dialog).getByRole('radiogroup', { name: 'Schedule' });
    for (const radio of within(schedule).getAllByRole('radio')) {
      await user.click(radio);
      expect(within(dialog).getAllByText(NOTE)).toHaveLength(1);
      expect(within(date).getByLabelText('Pick a date')).toHaveAccessibleDescription(NOTE);
    }
    await chooseSchedule(user, dialog, 'None');
    setDate(dialog, '2026-12-12');
    expect(within(dialog).queryByText(NOTE)).toBeNull();
  });

  it('shows on a saved Entry that is dated in the future', async () => {
    const saved = testEntry({ id: 'e1' as EntryId, occurredOn: '2026-12-20' as CivilDate });
    openSchedule('/entries/e1', entrySeed([saved]));
    const dialog = await editor('Edit entry');
    expect(within(dialog).getAllByText(NOTE)).toHaveLength(1);
    setDate(dialog, '2026-12-12');
    expect(within(dialog).queryByText(NOTE)).toBeNull();
  });

  it('does not stop the save', async () => {
    const { user, dialog, rows } = await open('/entries/new');
    await fillEntry(user, dialog);
    setDate(dialog, '2026-12-20');
    expect(within(dialog).getByText(NOTE)).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await closed('New entry');
    expect(await rows()).toMatchObject([{ occurred_on: '2026-12-20' }]);
  });
});
