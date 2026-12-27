/** A new Entry linked to a Loan that was stored while its answer got lost takes no other amount (#700). */
import { loanStatement, testLoan } from '@/db/testing/loan-fixture';
import type { LoanId } from '@/domain';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';

import { openKeptApp } from './helpers/kept-app';
import {
  amountField,
  button,
  inEditor,
  type KeptApp,
  press,
  queryEditor,
  typeAmount,
} from './helpers/kept-editor';
import { startClock } from './helpers/schedule-app';

const CAR = testLoan({
  id: 'l-car' as LoanId,
  name: 'Car loan',
  direction: 'borrowed',
  principal: 10000 as never,
  countedCategoryId: 'cat-transport' as never,
});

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

it('keeps the one amount when the answer is lost and another is typed', async () => {
  const app = await openKeptApp('/entries', [loanStatement(CAR)]);
  opened = app;
  await screen.findByRole('navigation', { name: 'Workspaces' });
  await app.go('/entries/new');
  await within(await screen.findByRole('dialog', { name: 'New entry' })).findByLabelText('Amount');
  await app.settle();
  await typeAmount(app, '10');
  await app.user.click(button('Groceries'));
  await app.user.click(await inEditor().findByRole('combobox', { name: 'Loan' }));
  await app.user.click(await screen.findByRole('option', { name: 'Car loan' }));
  const stored = async () =>
    (await app.query<{ amount: number }>(`SELECT amount FROM entries WHERE loan_id = 'l-car'`)).map(
      (row) => row.amount,
    );

  app.loseAnswer();
  await press(app);
  expect([await stored(), app.unsaved()]).toEqual([[1000], 1]);
  expect(amountField()).toBeDisabled();
  expect(button('Save')).toBeDisabled();
  await app.user.type(amountField(), '50');
  await press(app);
  expect(amountField()).toHaveValue('10');

  await app.retry();
  expect([await stored(), app.unsaved()]).toEqual([[1000], 0]);
  expect(queryEditor()).toBeNull();
});
