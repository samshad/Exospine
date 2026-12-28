/** A change of currency says at once why the amount cannot be saved (#700). */
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FORMS, openForm } from './helpers/currency-error-forms';
import { startClock } from './helpers/schedule-app';

const DECIMALS = "JPY amounts can't have decimals";
const ZERO = 'Enter an amount above zero';
const ANY_AMOUNT_ERROR = /amounts can't have decimals|Enter an amount above zero/;

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

describe.each(FORMS)('the $form form and a new currency', (of) => {
  it('says at once that yen take no decimals, and saves once they are gone', async () => {
    const app = await openForm(of, 'saved');
    expect(app.amount()).toHaveValue('1150.00');
    expect(app.form().queryByText(DECIMALS)).toBeNull();

    await app.pick('JPY');

    expect(app.form().getByText(DECIMALS)).toBeVisible();
    expect(app.saveButton()).toBeDisabled();
    expect(await app.stored()).toEqual([{ amount: 115000, currency: 'USD' }]);

    await app.user.clear(app.amount());
    await app.user.type(app.amount(), '1150');
    expect(app.form().queryByText(DECIMALS)).toBeNull();
    await app.user.click(app.saveButton());
    await app.settle();
    expect(await app.stored()).toEqual([{ amount: 1150, currency: 'JPY' }]);
  });

  it('shows no amount error for a currency with the same decimals', async () => {
    const app = await openForm(of, 'saved');
    await app.pick('CAD');
    expect(app.form().queryByText(ANY_AMOUNT_ERROR)).toBeNull();
  });

  it('shows no amount error when the amount is empty', async () => {
    const app = await openForm(of, 'created');
    expect(app.amount()).toHaveValue('');
    await app.pick('JPY');
    expect(app.form().queryByText(ANY_AMOUNT_ERROR)).toBeNull();
  });

  it('says an amount of 0 has to be above zero, not that it has decimals', async () => {
    const app = await openForm(of, 'created');
    await app.fill('0');
    expect(screen.queryByText(ANY_AMOUNT_ERROR)).toBeNull();

    await app.pick('JPY');

    expect(app.form().getByText(ZERO)).toBeVisible();
    expect(app.form().queryByText(DECIMALS)).toBeNull();
  });

  it('shows no amount error when another field changes', async () => {
    const app = await openForm(of, 'created');
    await app.fill('0');
    await app.user.type(app.form().getByLabelText(of.name), 'Trip');
    expect(app.form().queryByText(ANY_AMOUNT_ERROR)).toBeNull();
  });
});

describe('the currency that follows a picked Account', () => {
  const [loan, ...others] = FORMS;

  it('says at once that yen take no decimals in the Loan form', async () => {
    const app = await openForm(loan, 'saved');
    await app.user.click(app.form().getByRole('radio', { name: /one of my accounts/ }));
    await app.settle();
    const pickAccount = async (name: RegExp) => {
      await app.user.click(app.form().getByRole('combobox', { name: 'Account' }));
      await app.user.click(await screen.findByRole('option', { name }));
      await app.settle();
    };
    await pickAccount(/^Dollars/);
    expect(app.amount()).toHaveValue('1150.00');
    expect(app.form().queryByText(DECIMALS)).toBeNull();

    await pickAccount(/^Yen/);

    expect(app.form().getByText(DECIMALS)).toBeVisible();
    expect(app.saveButton()).toBeDisabled();
    expect(await app.stored()).toEqual([{ amount: 115000, currency: 'USD' }]);
  });

  it.each(others)('has no Account to follow in the $form form', async (of) => {
    const app = await openForm(of, 'created');
    expect(app.form().queryByRole('combobox', { name: /Account/ })).toBeNull();
  });
});
