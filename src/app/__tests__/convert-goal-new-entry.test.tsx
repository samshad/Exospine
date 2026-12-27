/** #704: a new Entry that leaves Transfer with "Take out of goal" still goes by its direction. */
import { act, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { ADD, open, save, savedInGoal, TAKE, turn } from './helpers/convert-goal';
import { editor, startClock } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

/** A new Transfer taking out of the Goal, saved after a switch to `mode`. */
async function savedAs(mode: 'Income' | 'Expense', category: string) {
  const app = open('/entries/new?mode=transfer&goal=g1');
  const { user } = app;
  const dialog = await editor('New entry');
  await user.click(within(dialog).getByRole('combobox', { name: 'From' }));
  await user.click(await screen.findByRole('option', { name: 'Savings · CAD' }));
  await user.click(await within(dialog).findByRole('radio', { name: TAKE }));
  await user.click(within(dialog).getByRole('tab', { name: mode }));
  const entry = await editor('New entry');
  await user.click(await within(entry).findByRole('button', { name: category }));
  await user.type(within(entry).getByLabelText('Amount'), '500');
  await save(app, 'New entry');
  const [row] = await app.query(
    "SELECT id, goal_id, goal_takes_out, direction FROM entries WHERE id <> 'before'",
  );
  return { app, row };
}

async function turned(app: ReturnType<typeof open>, id: string, field: 'From' | 'To') {
  await act(() => app.router.navigate(`/entries/${id}`));
  return turn(app, field);
}

it('adds for an income, and starts on adding when it is turned later', async () => {
  const { app, row } = await savedAs('Income', 'Side income');
  expect(row).toMatchObject({ direction: 'inflow', goal_id: 'g1', goal_takes_out: 1 });
  expect(await savedInGoal(app)).toBe(550000);
  const dialog = await turned(app, String(row?.id), 'From');
  expect(within(dialog).getByRole('radio', { name: ADD })).toBeChecked();
  await save(app);
  expect(await savedInGoal(app)).toBe(550000);
});

it('subtracts for an expense, and starts on taking out when it is turned later', async () => {
  const { app, row } = await savedAs('Expense', 'Groceries');
  expect(row).toMatchObject({ direction: 'outflow', goal_id: 'g1', goal_takes_out: 1 });
  expect(await savedInGoal(app)).toBe(450000);
  const dialog = await turned(app, String(row?.id), 'To');
  expect(within(dialog).getByRole('radio', { name: TAKE })).toBeChecked();
  await save(app);
  expect(await savedInGoal(app)).toBe(450000);
});
