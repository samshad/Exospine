/** A linked save holds its Loan (#700): it does not disturb its own editor, and no Installment is paid twice. */
import { heldLoanActions } from '@/components/domain/held-loan-actions';
import type { LoanId } from '@/domain';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';

import { KEPT_LINE } from './helpers/kept-app';
import { amountField, button, type KeptApp, press, typeAmount } from './helpers/kept-editor';
import { fillLinked, loanPayments, openLoanApp, pickLoan } from './helpers/linked-held';
import { startClock } from './helpers/schedule-app';

const ADD_ANOTHER = 'Save & add another';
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

const held = () => heldLoanActions.holdsAny(['pay:l1' as `pay:${LoanId}`]);

async function open() {
  opened = await openLoanApp();
  return opened;
}

/** The form that "Save & add another" left open is filled in again for the same Loan. */
async function fillAgain(app: KeptApp) {
  expect(amountField()).toHaveValue('');
  await typeAmount(app, '250');
  await pickLoan(app, 'Car loan');
  expect(button(ADD_ANOTHER)).toBeEnabled();
}

const TWO_PAID = [
  'posted 25000 2026-12-12',
  'posted 25000 2026-12-12',
  'scheduled 25000 2027-02-05',
  'scheduled 25000 2027-03-05',
];

it('Save & add another twice for one Loan: each takes the next Installment, and nothing says "not saved"', async () => {
  const app = await open();
  await fillLinked(app);
  let isLineSeen = false;
  const watch = new MutationObserver(() => {
    isLineSeen ||= screen.queryByText(KEPT_LINE) !== null;
  });
  watch.observe(document.body, { childList: true, subtree: true, characterData: true });
  await press(app, ADD_ANOTHER);
  await fillAgain(app);
  await press(app, ADD_ANOTHER);
  watch.disconnect();
  expect(isLineSeen).toBe(false);
  expect(await loanPayments(app)).toEqual(TWO_PAID);
  expect(held()).toBe(false);
});

it('Save & add another twice, the first refused by storage at first: both are stored', async () => {
  const app = await open();
  await fillLinked(app);
  app.refuse();
  await press(app, ADD_ANOTHER);
  expect(held()).toBe(true);
  await app.mend();
  await app.settle();
  await fillAgain(app);
  await press(app, ADD_ANOTHER);
  expect(await loanPayments(app)).toEqual(TWO_PAID);
  expect(held()).toBe(false);
});

it.each(['Pay now', 'Mark paid'])(
  'a linked save is kept, then %s on the same Installment: it is paid once',
  async (name) => {
    const app = await open();
    await fillLinked(app);
    app.refuse();
    await press(app);
    await app.user.click(button('Cancel'));
    await app.settle();
    if (name === 'Pay now') {
      await app.go('/entries/scheduled');
      await app.settle();
      const [first] = await screen.findAllByRole('button', { name });
      if (first === undefined) throw new Error('No Pay now');
      await app.user.click(first);
      await app.settle();
    } else {
      await app.go('/entries/i2');
      const dialog = within(await screen.findByRole('dialog', { name: 'Edit entry' }));
      await dialog.findByLabelText('Amount');
      await app.settle();
      await press(app, name);
    }
    await app.mend();
    await app.settle();
    await app.settle();
    expect(await loanPayments(app)).toEqual([
      'posted 25000 2026-12-12',
      'scheduled 25000 2027-01-05',
      'scheduled 25000 2027-02-05',
      'scheduled 25000 2027-03-05',
    ]);
    expect(app.unsaved()).toBe(0);
    expect(held()).toBe(false);
  },
);
