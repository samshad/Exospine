/** A Transfer linked to a Goal asks whether it adds to the Goal or takes out of it (#704). */
import { testTransfer } from '@/db/testing';
import { entrySeed } from '@/db/testing/seeds';
import type { AccountId, CurrencyCode } from '@/domain';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { CHIP, open, seed, start, startGoalClock, stopGoalApp } from './helpers/goal-currency-app';

beforeEach(startGoalClock);
afterEach(stopGoalApp);

const ADD_CHOICE = 'Add to goal';
const TAKE_CHOICE = 'Take out of goal';
const OUT_CHIP = 'Taking out of: Holiday';
const CAD = { currency: 'CAD' as CurrencyCode };

const SQL = 'SELECT direction, goal_id, goal_takes_out FROM entries ORDER BY direction';
const halves = (goalId: string | null, takesOut: number) =>
  ['inflow', 'outflow'].map((direction) => ({
    direction,
    goal_id: goalId,
    goal_takes_out: takesOut,
  }));

async function transfer() {
  const app = await open('/entries/new?mode=transfer', CAD);
  const { dialog, pick, user, settle } = app;
  await pick('From', 'Wallet');
  await pick('To', 'Savings');
  const goal = async (name: string) => {
    await user.click(within(dialog).getByRole('combobox', { name: 'Goal' }));
    await user.click(await screen.findByRole('option', { name }));
    await settle();
  };
  const choice = (name: string) => within(dialog).getByRole('radio', { name });
  const choose = async (name: string) => {
    await user.click(choice(name));
    await settle();
  };
  return { ...app, goal, choice, choose };
}

describe('Transfer with a Goal link', () => {
  it('asks only once a Goal is picked, with adding chosen', async () => {
    const { dialog, goal, choice } = await transfer();
    expect(within(dialog).queryByRole('radio', { name: ADD_CHOICE })).toBeNull();
    await goal('Holiday');
    expect(choice(ADD_CHOICE)).toBeChecked();
    expect(choice(TAKE_CHOICE)).not.toBeChecked();
    expect(within(dialog).getByText(CHIP)).toBeVisible();
  });

  it('saves the take-out on both halves, by keyboard', async () => {
    const { dialog, goal, choice, user, save, query } = await transfer();
    await goal('Holiday');
    choice(ADD_CHOICE).focus();
    await user.keyboard('{ArrowRight}');
    expect(choice(TAKE_CHOICE)).toBeChecked();
    expect(within(dialog).getByText(OUT_CHIP)).toBeVisible();
    await save();
    expect(await query(SQL)).toEqual(halves('goal-1', 1));
  });

  it('keeps the answer for the next one', async () => {
    const { dialog, goal, choose, choice, user, settle } = await transfer();
    await goal('Holiday');
    await choose(TAKE_CHOICE);
    await user.type(within(dialog).getByLabelText('Amount'), '5');
    await user.click(within(dialog).getByRole('button', { name: 'Save & add another' }));
    await settle();
    expect(choice(TAKE_CHOICE)).toBeChecked();
    expect(within(dialog).getByText(OUT_CHIP)).toBeVisible();
  });

  it('starts on adding again after the Goal is removed and picked', async () => {
    const { goal, choose, choice } = await transfer();
    await goal('Holiday');
    await choose(TAKE_CHOICE);
    await goal('No goal');
    await goal('Holiday');
    expect(choice(ADD_CHOICE)).toBeChecked();
  });

  it('shows no choice on an expense', async () => {
    const app = await open('/entries/new?goal=goal-1', CAD);
    expect(within(app.dialog).getByRole('combobox', { name: 'Goal' })).toBeVisible();
    expect(within(app.dialog).queryByRole('radio', { name: ADD_CHOICE })).toBeNull();
  });
});

describe('A saved Transfer with a Goal link', () => {
  const saved = testTransfer('t', 'cad1' as AccountId, 'cad2' as AccountId, {
    goalId: 'goal-1',
  });

  it('saves a change of the answer alone on both halves', async () => {
    const app = await start([...seed(CAD), ...entrySeed(saved)]);
    await app.go('/entries/t-in');
    const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
    await within(dialog).findByRole('radio', { name: ADD_CHOICE });
    await app.settle();
    expect(within(dialog).getByRole('radio', { name: ADD_CHOICE })).toBeChecked();
    await app.user.click(within(dialog).getByRole('radio', { name: TAKE_CHOICE }));
    await app.user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await app.settle();
    expect(await app.query(SQL)).toEqual(halves('goal-1', 1));
  });
});
