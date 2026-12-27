import { entrySeed, testEntry } from '@/db/testing';
import type { CivilDate, EntryId } from '@/domain';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { closed, editor, openSchedule, startClock } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const waiting = testEntry({
  id: 'w1' as EntryId,
  title: 'Rent',
  status: 'scheduled',
  occurredOn: '2026-12-10' as CivilDate,
  dueOn: '2026-12-10' as CivilDate,
  scheduleKind: 'upcoming',
});

function openWaiting() {
  const app = openSchedule('/entries/w1', entrySeed([waiting]));
  return { ...app, status: async () => (await app.rows()).map((row) => row.status) };
}

describe('Undo of a resolution', () => {
  it('puts the entry back to waiting after the editor has closed', async () => {
    const { user, status } = openWaiting();
    const dialog = await editor('Edit entry');
    await user.click(within(dialog).getByRole('button', { name: 'Mark paid' }));
    await closed('Edit entry');
    await screen.findByText('Marked paid.');
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await vi.waitFor(async () => {
      expect(await status()).toEqual(['scheduled']);
    });
  });

  it("says Couldn't undo. Its account is closed. when the account was closed meanwhile (story 51)", async () => {
    const { user, write, status } = openWaiting();
    const dialog = await editor('Edit entry');
    await user.click(within(dialog).getByRole('button', { name: 'Mark paid' }));
    await closed('Edit entry');
    await screen.findByText('Marked paid.');
    await write("UPDATE accounts SET is_closed = 1 WHERE id = 'default'");
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(await screen.findByText("Couldn't undo. Its account is closed.")).toBeVisible();
    expect(await status()).toEqual(['posted']);
  });
});
