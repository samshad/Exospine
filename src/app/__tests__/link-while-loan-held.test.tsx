/** An Entry linked to a Loan while "Pay all due" is still saving a payment of the same Loan (#700). */
import { screen, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';

import { rentBill } from './helpers/installment-seed';
import { KEPT_LINE } from './helpers/kept-app';
import { button, inEditor, type KeptApp, press } from './helpers/kept-editor';
import { fillLinked, keepPayAll, loanPayments, openLoanApp } from './helpers/linked-held';
import { entrySeed } from '@/db/testing';
import { startClock } from './helpers/schedule-app';

let opened: KeptApp | undefined;
// The first load of the lazy Loan code takes longer than `settle` waits.
beforeAll(async () => {
  await import('@/db/hooks/save-linked-entry');
});
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

/** December's 250.00 is kept by the Save Tracker; a 250.00 Entry linked to the Loan is filled in. */
async function keptThenLinked() {
  const app = await openLoanApp();
  opened = app;
  await keepPayAll(app);
  await fillLinked(app);
  return app;
}

it('Save waits for the held payment, so one December payment is stored', async () => {
  const app = await keptThenLinked();
  if (!button('Save').hasAttribute('disabled')) await press(app);
  await app.mend();
  await app.settle();
  expect(await loanPayments(app)).toEqual([
    'posted 25000 2026-12-12',
    'scheduled 25000 2027-01-05',
    'scheduled 25000 2027-02-05',
    'scheduled 25000 2027-03-05',
  ]);
});

it('while the hold is on, an Entry without a Loan saves; Save comes on again by itself', async () => {
  const app = await keptThenLinked();
  expect(button('Save')).toBeDisabled();
  expect(button('Save & add another')).toBeDisabled();
  // The Enter key cannot go around the button.
  await app.user.type(inEditor().getByLabelText('Amount'), '{Enter}');
  await app.settle();
  expect(app.unsaved()).toBe(1);

  await app.user.click(inEditor().getByRole('combobox', { name: 'Loan' }));
  await app.user.click(await screen.findByRole('option', { name: 'No loan' }));
  expect(button('Save')).toBeEnabled();
  await app.user.click(inEditor().getByRole('combobox', { name: 'Loan' }));
  await app.user.click(await screen.findByRole('option', { name: 'Car loan' }));
  expect(button('Save')).toBeDisabled();

  await app.mend();
  await app.settle();
  expect(button('Save')).toBeEnabled();
  await press(app);
  expect(await loanPayments(app)).toEqual([
    'posted 25000 2026-12-12',
    'posted 25000 2026-12-12',
    'scheduled 25000 2027-02-05',
    'scheduled 25000 2027-03-05',
  ]);
});

it('the other way round: a linked save is kept first; Record payment and Pay all due wait', async () => {
  // The rent gives Pay all due something to pay beside the Loan.
  const app = await openLoanApp(entrySeed([rentBill()]));
  opened = app;
  await fillLinked(app);
  app.refuse();
  await press(app);
  await app.user.click(button('Cancel'));
  await app.settle();
  await app.go('/plan/loans/l1');
  await app.user.click(await screen.findByRole('button', { name: 'Record Payment' }));
  const dialog = within(await screen.findByRole('dialog', { name: 'Pay loan' }));
  // An amount is typed, so only the held save turns Pay off.
  await app.user.type(await dialog.findByLabelText('Amount'), '250');
  await app.settle();
  expect(dialog.getByRole('button', { name: 'Pay' })).toBeDisabled();
  expect(dialog.getByText(KEPT_LINE)).toBeVisible();
  await app.user.click(dialog.getByRole('button', { name: 'Cancel' }));
  await app.go('/entries/scheduled');
  await app.settle();
  await app.user.click(await screen.findByRole('button', { name: /^Pay all due/ }));
  await app.settle();
  await app.mend();
  await app.settle();
  expect(await loanPayments(app)).toEqual([
    'posted 25000 2026-12-12',
    'scheduled 25000 2027-01-05',
    'scheduled 25000 2027-02-05',
    'scheduled 25000 2027-03-05',
  ]);
  expect(await app.query("SELECT status FROM entries WHERE id = 'rent'")).toEqual([
    { status: 'posted' },
  ]);
});
