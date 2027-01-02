/** #707 row 3: which forms have a "Loan amount" field, and which show the note under it. */
import { screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import {
  accountLoan,
  chequingPayment,
  NOTE,
  openFix,
  setLoanClock,
} from './helpers/loan-amount-fix-setup';
import { dialog, openLoanEditor, savedLoan } from './helpers/loan-editor-setup';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
setLoanClock();

it.each([
  ['without payments', []],
  ['with a payment', chequingPayment(10000)],
])('row 3: a saved account Loan %s has the field and the note', async (_name, payments) => {
  const app = await openFix([...accountLoan(), ...payments]);
  expect(app.amount()).toBeEnabled();
  expect(app.amount().value.replace(/,/g, '')).toBe('1000.00');
  const note = app.editor().getByText(NOTE);
  expect(note).toBeVisible();
  // The note stands under the field.
  expect(
    app.amount().compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  await app.typeAmount('900');
  expect(app.amount()).toHaveValue('900');
});

it('row 3: a Loan with no Account has the field and no note', async () => {
  openLoanEditor('/plan/loans/loan-1/edit', savedLoan());
  await dialog('Edit loan');
  await screen.findByDisplayValue('Loan to Sam');
  expect(screen.getByLabelText('Loan amount')).toBeEnabled();
  expect(screen.queryByText(NOTE)).toBeNull();
});

it('row 3: a new Loan shows no note', async () => {
  openLoanEditor('/plan/loans/new');
  await dialog('New loan');
  expect(await screen.findByLabelText('Loan amount')).toBeEnabled();
  expect(screen.queryByText(NOTE)).toBeNull();
});
