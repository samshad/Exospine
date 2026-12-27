/** The Goal of a saved Transfer stays locked with a Closed Account or a missing half (#704). */
import { within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { startGoalClock, stopGoalApp } from './helpers/goal-currency-app';
import {
  ADD_CHOICE,
  HOLIDAY,
  openSaved,
  savedTransfer,
  TAKE_CHOICE,
} from './helpers/saved-goal-transfer';

beforeEach(startGoalClock);
afterEach(stopGoalApp);

const CLOSE = { sql: "UPDATE accounts SET is_closed = 1 WHERE id = 'cad1'" };
const linked = savedTransfer({ goalId: HOLIDAY, goalTakesOut: true });

describe('A locked Transfer with a Goal', () => {
  it.each([
    ['one half on a Closed Account', linked, [CLOSE]],
    ['the other half missing', [linked[1]], []],
  ])('keeps the picker and the choice off with %s', async (_name, entries, extra) => {
    const app = await openSaved(entries, undefined, extra);
    const dialog = await app.open();
    expect(app.goalPicker()).toHaveTextContent('Holiday');
    expect(app.goalPicker()).toBeDisabled();
    expect(app.choice(ADD_CHOICE)).toBeDisabled();
    expect(app.choice(TAKE_CHOICE)).toBeDisabled();
    expect(app.choice(TAKE_CHOICE)).toBeChecked();
    expect(within(dialog).queryByRole('button', { name: 'Save' })).toBeNull();
  });
});
