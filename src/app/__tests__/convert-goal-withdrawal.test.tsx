/** #704: an Entry tied to a Goal keeps its meaning when it becomes a Transfer. */
import type { CategoryId, MinorUnits } from '@/domain';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import {
  ADD,
  both,
  halves,
  open,
  pickGoal,
  save,
  savedInGoal,
  TAKE,
  tied,
  turn,
} from './helpers/convert-goal';
import { closed, editor, startClock } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const amount = 50000 as MinorUnits;
const withdrawal = tied('turned', { direction: 'outflow', amount });
const income = tied('turned', { direction: 'inflow', amount });
const radio = (dialog: HTMLElement, name: string) => within(dialog).getByRole('radio', { name });

it('keeps -500.00 when a linked Withdrawal is turned into a Transfer', async () => {
  const app = open('/entries/turned', withdrawal);
  const dialog = await turn(app, 'To');
  expect(await savedInGoal(app)).toBe(450000);
  expect(radio(dialog, TAKE)).toBeChecked();
  expect(within(dialog).getByText('Taking out of: Trip')).toBeVisible();
  await save(app);
  expect(await halves(app)).toEqual(both('g1', 1));
  expect(await savedInGoal(app)).toBe(450000);
});

it('keeps +500.00 when a linked income is turned into a Transfer', async () => {
  const app = open('/entries/turned', income);
  const dialog = await turn(app, 'From');
  expect(radio(dialog, ADD)).toBeChecked();
  await save(app);
  expect(await halves(app)).toEqual(both('g1', 0));
  expect(await savedInGoal(app)).toBe(550000);
});

it('stores "Add to goal" when the person picks it for a turned Withdrawal', async () => {
  const app = open('/entries/turned', withdrawal);
  const dialog = await turn(app, 'To');
  await app.user.click(radio(dialog, ADD));
  await save(app);
  expect(await halves(app)).toEqual(both('g1', 0));
  expect(await savedInGoal(app)).toBe(550000);
});

it('stores "Take out of goal" when the person picks it for a turned income', async () => {
  const app = open('/entries/turned', income);
  const dialog = await turn(app, 'From');
  await app.user.click(radio(dialog, TAKE));
  await save(app);
  expect(await halves(app)).toEqual(both('g1', 1));
  expect(await savedInGoal(app)).toBe(450000);
});

it('stores what shows when the Goal is changed during the turn', async () => {
  const app = open('/entries/turned', withdrawal);
  const dialog = await turn(app, 'To');
  await pickGoal(app, dialog, 'Car');
  expect(radio(dialog, TAKE)).toBeChecked();
  await save(app);
  expect(await halves(app)).toEqual(both('g2', 1));
  expect(await savedInGoal(app)).toBe(500000);
});

it('stores no link when the Goal is taken off during the turn', async () => {
  const app = open('/entries/turned', withdrawal);
  const dialog = await turn(app, 'To');
  await pickGoal(app, dialog, 'No goal');
  expect(within(dialog).queryByRole('radio', { name: TAKE })).toBeNull();
  await save(app);
  expect((await halves(app)).map((row) => row.goal_id)).toEqual([null, null]);
  expect(await savedInGoal(app)).toBe(500000);
});

it('starts on adding for an expense with no Goal that gets one on the Transfer', async () => {
  const app = open('/entries/turned', { ...withdrawal, goalId: null });
  const dialog = await turn(app, 'To');
  await pickGoal(app, dialog, 'Trip');
  expect(radio(dialog, ADD)).toBeChecked();
  await save(app);
  expect(await halves(app)).toEqual(both('g1', 0));
  expect(await savedInGoal(app)).toBe(550000);
});

it('stores no take-out on a turned expense that never had a Goal', async () => {
  const app = open('/entries/turned', { ...withdrawal, goalId: null });
  await turn(app, 'To');
  await save(app);
  expect(await halves(app)).toEqual(both(null, 0));
});

it('adds for a turned refund, which brings money in', async () => {
  const refund = { ...income, categoryId: 'cat-food' as CategoryId };
  const app = open('/entries/turned', refund);
  const dialog = await turn(app, 'From');
  expect(radio(dialog, ADD)).toBeChecked();
  await save(app);
  expect(await halves(app)).toEqual(both('g1', 0));
  expect(await savedInGoal(app)).toBe(550000);
});

it('closes without a question after a way back to Expense that changed nothing', async () => {
  const app = open('/entries/turned', withdrawal);
  const tab = async (name: string) =>
    app.user.click(within(await editor('Edit entry')).getByRole('tab', { name }));
  await tab('Transfer');
  await screen.findByRole('combobox', { name: 'From' });
  await tab('Expense');
  await screen.findByRole('combobox', { name: 'Account' });
  await app.user.keyboard('{Escape}');
  expect(screen.queryByRole('dialog', { name: 'Discard changes?' })).toBeNull();
  await closed('Edit entry');
});

it('answers again from the direction after a way back to Expense and Income', async () => {
  const app = open('/entries/turned', withdrawal);
  await turn(app, 'To');
  await app.user.click(screen.getByRole('tab', { name: 'Income' }));
  const dialog = await turn(app, 'From');
  expect(radio(dialog, ADD)).toBeChecked();
});
