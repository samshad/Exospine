import { type Entry, HOME_BOOK_ID } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { expect, it } from 'vitest';

import { useSaveGoalContribution } from '../hooks/use-goal-contribution';
import { goalStatement, testGoal } from '../testing/goal-fixture';
import { wrapperFor } from '../testing/query-wrapper';
import { amountOf, bill } from './schedule-fixtures';
import { openRefusing } from './shared-key-setup';

const goal = testGoal();
const series = (id: string, amount: number): Entry =>
  bill(id, '2027-01-05', {
    title: id,
    amount: amountOf(amount),
    direction: 'inflow',
    bookId: HOME_BOOK_ID,
  });

async function open() {
  const app = await openRefusing();
  await app.database.tracker.write('goal:seed', [goalStatement(goal)]);
  const { result } = renderHook(() => useSaveGoalContribution(), {
    wrapper: wrapperFor(app.database),
  });
  const press = (row: Entry) => () =>
    result.current.mutateAsync({ goalId: goal.id, rows: [row], next: [] });
  const titles = async () =>
    (
      await app.database.client.query<{ title: string }>('SELECT title FROM entries ORDER BY title')
    ).map((row) => row.title);
  return { ...app, press, titles };
}

// #736, below the screen only: the dialog holds the Goal until the first one is settled.
it('the same Recurring contribution sent again while it waits is stored once', async () => {
  const app = await open();
  app.disk.refuse = 9;
  await app.kept(app.press(series('weekly', 5000)));
  await app.kept(app.press(series('weekly', 5000)));
  await app.recover();
  await act(() => Promise.resolve());
  expect({ stored: await app.titles(), unsaved: app.unsaved() }).toEqual({
    stored: ['weekly'],
    unsaved: 0,
  });
});
