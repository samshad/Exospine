/** A saved Transfer can get, change and lose its Goal, and Delete with Undo keeps it (#704). */
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { startGoalClock, stopGoalApp } from './helpers/goal-currency-app';
import {
  ADD_CHOICE,
  CAR,
  halves,
  HOLIDAY,
  openSaved,
  SAVED_CAR,
  SAVED_HOLIDAY,
  savedTransfer,
  TAKE_CHOICE,
} from './helpers/saved-goal-transfer';

beforeEach(startGoalClock);
afterEach(stopGoalApp);

describe('The Goal of a saved Transfer', () => {
  it('is picked to take out, changed to another Goal and taken off', async () => {
    const app = await openSaved(savedTransfer());
    expect(await app.saved(HOLIDAY)).toBe(SAVED_HOLIDAY);

    await app.open();
    await app.goal('Holiday');
    await app.choose(TAKE_CHOICE);
    await app.press('Save');
    expect(await app.rows()).toEqual(halves(HOLIDAY, 1));
    expect(await app.saved(HOLIDAY)).toBe(SAVED_HOLIDAY - 1250);
    expect(await app.saved(CAR)).toBe(SAVED_CAR);

    await app.open();
    expect(app.choice(TAKE_CHOICE)).toBeChecked();
    await app.goal('Car');
    // Picked over a shown Goal: the answer stays.
    expect(app.choice(TAKE_CHOICE)).toBeChecked();
    await app.press('Save');
    expect(await app.rows()).toEqual(halves(CAR, 1));
    expect(await app.saved(HOLIDAY)).toBe(SAVED_HOLIDAY);
    expect(await app.saved(CAR)).toBe(SAVED_CAR - 1250);

    const dialog = await app.open();
    await app.goal('No goal');
    expect(within(dialog).queryByRole('radio', { name: ADD_CHOICE })).toBeNull();
    await app.press('Save');
    expect((await app.rows()).map((row) => row.goal_id)).toEqual([null, null]);
    expect(await app.saved(HOLIDAY)).toBe(SAVED_HOLIDAY);
    expect(await app.saved(CAR)).toBe(SAVED_CAR);
  });

  it('is changed back by a second save, and Saved is as before', async () => {
    const app = await openSaved(savedTransfer({ goalId: HOLIDAY }));
    expect(await app.saved()).toBe(SAVED_HOLIDAY + 1250);
    await app.open();
    await app.choose(TAKE_CHOICE);
    await app.press('Save');
    expect(await app.saved()).toBe(SAVED_HOLIDAY - 1250);
    // An edit offers no Undo.
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();

    await app.open();
    await app.choose(ADD_CHOICE);
    await app.press('Save');
    expect(await app.rows()).toEqual(halves(HOLIDAY, 0));
    expect(await app.saved()).toBe(SAVED_HOLIDAY + 1250);
  });

  it('comes back with its direction on both halves when Delete is undone', async () => {
    const app = await openSaved(savedTransfer({ goalId: HOLIDAY, goalTakesOut: true }));
    await app.open();
    await app.press('Delete');
    expect(await app.rows()).toEqual([]);
    expect(await app.saved()).toBe(SAVED_HOLIDAY);

    await app.user.click(screen.getByRole('button', { name: 'Undo' }));
    await app.settle();
    expect(await app.rows()).toEqual(halves(HOLIDAY, 1));
    expect(await app.saved()).toBe(SAVED_HOLIDAY - 1250);
  });
});
