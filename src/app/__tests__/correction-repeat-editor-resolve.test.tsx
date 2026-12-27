/** #714, way 5: the editor of a waiting Balance Correction has nothing to pay or skip. */
import { entrySeed, testEntry } from '@/db/testing';
import type { CivilDate, Direction } from '@/domain';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { editor, openSchedule, startClock } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const waitingCorrection = (direction: Direction) =>
  testEntry({
    kind: 'balance-correction',
    categoryId: null,
    title: 'Balance correction',
    amount: 5000 as never,
    direction,
    status: 'scheduled',
    scheduleKind: 'repeating',
    dueOn: '2026-12-12' as CivilDate,
    repeatEvery: 1,
    repeatUnit: 'monthly',
    seriesId: 'c1',
  });

describe('the editor of a waiting Balance Correction (#714)', () => {
  it.each(['outflow', 'inflow'] as const)(
    'shows no Mark paid, Receive or Skip for an %s, with Delete there',
    async (direction) => {
      const { user } = openSchedule(
        '/entries/scheduled',
        entrySeed([waitingCorrection(direction)]),
      );
      await user.click(await screen.findByRole('button', { name: /Balance correction/ }));
      const dialog = await editor('Edit entry');
      expect(within(dialog).getByRole('button', { name: 'Delete' })).toBeEnabled();
      for (const name of ['Mark paid', 'Receive', 'Skip']) {
        expect(within(dialog).queryByRole('button', { name })).not.toBeInTheDocument();
      }
      expect(
        within(dialog).getByText(
          "This balance correction is never paid. Delete it if you don't need it.",
        ),
      ).toBeVisible();
    },
  );
});
