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

describe('a waiting Repeating entry in the editor', () => {
  it('comes back from Recently Deleted still waiting, with its schedule (story 32)', async () => {
    const app = openSchedule('/entries/w1', entrySeed([waiting]));
    const dialog = await editor('Edit entry');
    await app.user.click(within(dialog).getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Entry deleted')).toBeVisible();
    await closed('Edit entry');
    expect(await app.rows()).toEqual([]);
    await app.user.click(await screen.findByRole('link', { name: 'Recently Deleted' }));
    const item = await screen.findByRole('listitem', { name: 'Rent' });
    await app.user.click(within(item).getByRole('button', { name: 'Restore' }));
    expect(await screen.findByText('Entry restored')).toBeVisible();
    await vi.waitFor(async () => {
      expect(await app.rows()).toMatchObject([
        {
          id: 'w1',
          status: 'scheduled',
          schedule_kind: 'repeating',
          due_on: '2026-12-20',
          repeat_every: 1,
          repeat_unit: 'monthly',
          series_id: 's1',
          series_on: '2026-12-20',
        },
      ]);
    });
  });

  it('pays on the changed Date without asking Move which ones?, and the Series stays put (story 44)', async () => {
    const { user, rows } = openSchedule('/entries/w1', entrySeed([waiting]));
    const dialog = await editor('Edit entry');
    setDate(dialog, '2026-12-11');
    await user.click(within(dialog).getByRole('button', { name: 'Mark paid' }));
    await closed('Edit entry');
    expect(screen.queryByRole('dialog', { name: 'Move which ones?' })).toBeNull();
    expect(await rows()).toMatchObject([
      { id: 'w1', status: 'posted', occurred_on: '2026-12-11', due_on: '2026-12-20' },
      { status: 'scheduled', due_on: '2027-01-20' },
    ]);
  });
});
