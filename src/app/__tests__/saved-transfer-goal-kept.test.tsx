/** What a saved Transfer's Goal does when it is not the thing edited, or the data moved on (#704). */
import type { CurrencyCode } from '@/domain';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { REMOVED, startGoalClock, stopGoalApp } from './helpers/goal-currency-app';
import {
  halves,
  HOLIDAY,
  openSaved,
  SAVED_HOLIDAY,
  savedTransfer,
  TAKE_CHOICE,
} from './helpers/saved-goal-transfer';

beforeEach(startGoalClock);
afterEach(stopGoalApp);

const EUR = { currency: 'EUR' as CurrencyCode };
const TITLES = `SELECT title, goal_id, goal_takes_out FROM entries WHERE kind = 'transfer'`;
const offered = () => screen.getAllByRole('option').map((option) => option.textContent);

describe('A saved Transfer whose title alone is changed', () => {
  it('keeps the take-out, and Saved does not move', async () => {
    const app = await openSaved(savedTransfer({ goalId: HOLIDAY, goalTakesOut: true }));
    await app.open();
    await app.title('Moved');
    await app.press('Save');
    const row = { title: 'Moved', goal_id: 'goal-1', goal_takes_out: 1 };
    expect(await app.query(TITLES)).toEqual([row, row]);
    expect(await app.saved()).toBe(SAVED_HOLIDAY - 1250);
  });

  // `goal_takes_out` is 0 on every row from before the column.
  it('still adds when it was saved before the choice existed', async () => {
    const app = await openSaved(savedTransfer({ goalId: HOLIDAY }));
    expect(await app.rows()).toEqual(halves('goal-1', 0));
    expect(await app.saved()).toBe(SAVED_HOLIDAY + 1250);
    await app.open();
    await app.title('Moved');
    await app.press('Save');
    const row = { title: 'Moved', goal_id: 'goal-1', goal_takes_out: 0 };
    expect(await app.query(TITLES)).toEqual([row, row]);
    expect(await app.saved()).toBe(SAVED_HOLIDAY + 1250);
  });
});

describe('A saved Transfer and a Goal in another currency', () => {
  it('is not offered that Goal', async () => {
    const app = await openSaved(savedTransfer(), EUR);
    await app.open();
    await app.user.click(app.goalPicker());
    expect(offered()).toEqual(['No goal', 'Car']);
  });

  // A saved row keeps its own link while its currency stays; Saved counts none of it (#769).
  it('keeps a link it already has, and offers it no more once taken off', async () => {
    const app = await openSaved(savedTransfer({ goalId: HOLIDAY, goalTakesOut: true }), EUR);
    const dialog = await app.open();
    expect(app.goalPicker()).toHaveTextContent('Holiday');
    expect(app.choice(TAKE_CHOICE)).toBeChecked();
    expect(within(dialog).queryByText(REMOVED)).toBeNull();
    await app.title('Moved');
    await app.press('Save');
    expect(await app.rows()).toEqual(halves('goal-1', 1));
    await app.open();
    await app.goal('No goal');
    await app.user.click(app.goalPicker());
    expect(offered()).toEqual(['No goal', 'Car']);
  });
});

/** The data changes behind the open form, then the person comes back to the window. */
async function changedElsewhere(sql: string) {
  const app = await openSaved(savedTransfer({ goalId: HOLIDAY }));
  await app.open();
  await app.choose(TAKE_CHOICE);
  await app.meanwhile([{ sql }]);
  await app.lookAgain();
  return app;
}

const saveButton = () => screen.queryByRole('button', { name: 'Save' });

describe('A saved Transfer changed elsewhere while its form is open', () => {
  it('takes the new title and writes the chosen direction on both halves', async () => {
    const app = await changedElsewhere(
      `UPDATE entries SET title = 'Theirs' WHERE transfer_group = 't'`,
    );
    await app.press('Save');
    const row = { title: 'Theirs', goal_id: 'goal-1', goal_takes_out: 1 };
    expect(await app.query(TITLES)).toEqual([row, row]);
  });

  it('is locked once one of its Accounts is closed', async () => {
    const app = await changedElsewhere(`UPDATE accounts SET is_closed = 1 WHERE id = 'cad1'`);
    expect(saveButton()).toBeNull();
    expect(app.choice(TAKE_CHOICE)).toBeDisabled();
    expect(await app.rows()).toEqual(halves('goal-1', 0));
  });

  it('offers no Save once it is deleted, and no half comes back', async () => {
    const app = await changedElsewhere(`DELETE FROM entries WHERE transfer_group = 't'`);
    expect(screen.getByText('Could not open the entry. Try again.')).toBeVisible();
    expect(saveButton()).toBeNull();
    expect(await app.rows()).toEqual([]);
  });
});
