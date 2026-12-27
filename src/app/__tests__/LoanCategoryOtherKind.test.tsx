import { categorySeed, testCategory } from '@/db/testing';
import type { CategoryId } from '@/domain';
import { screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { dialog, openLoanEditor, paymentSeed, savedLoan } from './helpers/loan-editor-setup';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

// A level move can put an Income Category under an Expense one: the Loan then counts under a kind
// its editor does not offer.
it('a Loan whose Category is of the other kind still saves a changed name, Category kept', async () => {
  const travel = 'cat-travel' as CategoryId;
  const { user, loans } = openLoanEditor('/plan/loans/loan-1/edit', [
    ...categorySeed([testCategory({ id: travel, name: 'Travel', kind: 'expense' })]),
    ...savedLoan({ countedCategoryId: travel }),
    ...paymentSeed(1000),
  ]);
  await dialog('Edit loan');
  await screen.findByDisplayValue('Loan to Sam');
  const name = screen.getByDisplayValue('Loan to Sam');
  await user.type(name, ' again');
  await user.click(screen.getByRole('button', { name: /^Save$/ }));

  expect(await screen.findByText('Saved.')).toBeVisible();
  await waitFor(async () => {
    expect(await loans()).toMatchObject([
      { name: 'Loan to Sam again', counted_category_id: 'cat-travel' },
    ]);
  });
});
