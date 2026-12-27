import { entrySeed, testEntry } from '@/db/testing';
import type { CivilDate, EntryId } from '@/domain';
import { within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { closed, editor, openSchedule, startClock } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

describe('a later Save of an entry that is paid or skipped', () => {
  it.each(['posted', 'skipped'] as const)(
    'leaves the %s status as stored (story 113)',
    async (status) => {
      const { user, rows } = openSchedule(
        '/entries/p1',
        entrySeed([
          testEntry({
            id: 'p1' as EntryId,
            status,
            occurredOn: '2026-12-10' as CivilDate,
            dueOn: '2026-12-10' as CivilDate,
            scheduleKind: 'upcoming',
          }),
        ]),
      );
      const dialog = await editor('Edit entry');
      expect(within(dialog).queryByRole('button', { name: 'Mark paid' })).toBeNull();
      const title = within(dialog).getByLabelText('Title (optional)');
      await user.type(title, 'x');
      await user.click(within(dialog).getByRole('button', { name: 'Save' }));
      await closed('Edit entry');
      expect(await rows()).toMatchObject([{ id: 'p1', status, title: 'x' }]);
    },
  );

  it('keeps Posted when auto-pay paid it behind the open editor (story 113)', async () => {
    const { user, rows, write } = openSchedule(
      '/entries/w1',
      entrySeed([
        testEntry({
          id: 'w1' as EntryId,
          status: 'scheduled',
          occurredOn: '2026-12-10' as CivilDate,
          dueOn: '2026-12-10' as CivilDate,
          scheduleKind: 'upcoming',
        }),
      ]),
    );
    const dialog = await editor('Edit entry');
    await write("UPDATE entries SET status = 'posted' WHERE id = 'w1'");
    await user.type(within(dialog).getByLabelText('Title (optional)'), 'x');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await closed('Edit entry');
    expect(await rows()).toMatchObject([{ id: 'w1', status: 'posted', title: 'x' }]);
  });
});
