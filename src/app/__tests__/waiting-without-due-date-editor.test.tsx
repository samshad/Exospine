/** A bill stored without a Due date, waiting and once paid from the list, in the editor (#696). */
import { entrySeed, testEntry } from '@/db/testing';
import type { CivilDate, EntryId } from '@/domain';
import { act, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { closed, editor, openSchedule, startClock, type User } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const rent = testEntry({
  id: 'w1' as EntryId,
  title: 'Rent',
  status: 'scheduled',
  occurredOn: '2026-12-05' as CivilDate,
  dueOn: null,
  scheduleKind: 'upcoming',
});

async function retitle(user: User) {
  const dialog = await editor('Edit entry');
  const title = await within(dialog).findByLabelText('Title (optional)');
  await user.clear(title);
  await user.type(title, 'Office rent');
  await user.click(within(dialog).getByRole('button', { name: 'Save' }));
  await closed('Edit entry');
}

describe('a bill stored without a Due date, in the editor', () => {
  it('saves a new title while it waits', async () => {
    const { user, rows } = openSchedule('/entries/w1', entrySeed([rent]));
    await retitle(user);
    expect(await rows()).toMatchObject([
      { title: 'Office rent', status: 'scheduled', due_on: '2026-12-05' },
    ]);
  });

  it('saves a new title after Mark paid from the list', async () => {
    const { user, rows, router } = openSchedule('/entries/scheduled', entrySeed([rent]));
    await user.click(await screen.findByRole('button', { name: /Mark paid|Pay now/ }));
    await vi.waitFor(async () => {
      expect(await rows()).toMatchObject([{ status: 'posted' }]);
    });
    await act(() => router.navigate('/entries/w1'));
    await retitle(user);
    expect(await rows()).toMatchObject([{ title: 'Office rent', status: 'posted' }]);
  });
});
