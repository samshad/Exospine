/**
 * "Make it a tax payment" (#706) while its write waits: "Record payment" of the filed period offers
 * no amount. And what the Entry form behind the window says meanwhile.
 */
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { KEPT_LINE } from './helpers/kept-app';
import { startClock } from './helpers/schedule-app';
import { BUTTON, closed, type ConvertApp, expense, openConvert, top } from './helpers/tax-convert';
import { PAGE } from './helpers/tax-filing-screen';

let opened: ConvertApp | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

async function waiting() {
  const app = await openConvert(expense({ amount: 5000 as never }));
  opened = app;
  await app.press(BUTTON);
  app.refuse();
  await app.press('Save');
  await within(top()).findByText(KEPT_LINE);
  return app;
}

async function record(app: ConvertApp) {
  await app.go(PAGE);
  await app.settle();
  await app.user.click(await screen.findByRole('button', { name: /^Record payment/ }));
  const amount = await within(await screen.findByRole('dialog')).findByLabelText<HTMLInputElement>(
    'Amount',
  );
  await app.settle();
  return amount;
}

describe('"Record payment" while the change waits (#706)', () => {
  it('offers no amount, and what is left once "Paid" is read again', async () => {
    const app = await waiting();
    await app.press('Cancel');
    await closed();
    expect(await record(app)).toHaveValue('');
    await app.press('Cancel');
    await app.mend();
    expect(await screen.findByText('Paid $50.00 CAD, $70.00 CAD left')).toBeVisible();
    expect(await record(app)).toHaveValue('70.00');
  });
});

/** The Entry form behind the window: hidden from a screen reader, and under its backdrop. */
const behind = () => {
  const [editor] = screen.getAllByRole('dialog', { hidden: true });
  return editor?.textContent ?? '';
};

describe('the Entry form behind the window (#706)', () => {
  it('keeps the expense form while a saved change is still being confirmed', async () => {
    const app = await openConvert(expense());
    opened = app;
    await app.press(BUTTON);
    app.loseAnswer();
    await app.press('Save');
    await app.lookAgain();
    expect(await app.kind()).toBe('tax-settlement');
    expect(behind()).not.toContain('Tax payment');
    expect(behind()).toContain('Expense');
  });

  it('shows the expense as it is stored while the save waits', async () => {
    await waiting();
    expect(behind()).not.toContain('Tax payment');
    expect(behind()).toContain('Expense');
  });

  it('shows the expense again when the entry changed since', async () => {
    const app = await openConvert(expense());
    opened = app;
    await app.press(BUTTON);
    await app.meanwhile([
      { sql: "UPDATE entries SET updated_at = updated_at + 1 WHERE id = 'exp'", params: [] },
    ]);
    await app.press('Save');
    expect(behind()).not.toContain('Tax payment');
    expect(behind()).toContain('Expense');
  });
});
