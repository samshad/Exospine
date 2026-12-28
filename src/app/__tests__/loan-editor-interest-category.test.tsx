/** The interest Category of a saved Loan over the whole app. */
import { accountStatement, categorySeed, entrySeed } from '@/db/testing';
import { testAccount, testCategory, testEntry } from '@/db/testing';
import type { AccountId, CategoryId, EntryId, MinorUnits } from '@/domain';
import { screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { openKeptApp } from './helpers/kept-app';
import { savedLoan } from './helpers/loan-editor-setup';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

describe('the interest Category of a saved Loan (#744)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const fees = testCategory({ id: 'cat-fee' as CategoryId, name: 'Bank fees', kind: 'expense' });
  const seed = (interestCategoryId: CategoryId | null) => [
    accountStatement(testAccount({ id: 'acc-main' as AccountId, name: 'Main' })),
    ...categorySeed([fees]),
    ...savedLoan({
      direction: 'borrowed',
      startMode: 'account',
      accountId: 'acc-main' as AccountId,
      countedCategoryId: null,
      interestCategoryId,
    }),
  ];
  const payment = entrySeed([
    testEntry({
      id: 'pay-1' as EntryId,
      kind: 'loan-payment',
      loanId: 'loan-1',
      accountId: 'acc-main' as AccountId,
      categoryId: fees.id,
      amount: 5000 as MinorUnits,
      loanInterestAmount: 500 as MinorUnits,
    }),
  ]);
  const open = async (statements: Parameters<typeof openKeptApp>[1]) => {
    const app = await openKeptApp('/plan/loans/loan-1/edit', statements);
    await screen.findByDisplayValue('Loan to Sam');
    await app.settle();
    return app;
  };
  const stored = 'SELECT interest_category_id AS id FROM loans';
  const saveButton = () => screen.getByRole('button', { name: /^Save$/ });
  const fee = () => screen.getByRole('button', { name: 'Groceries' });

  it('is saved and shown again (story 17)', async () => {
    const app = await open(seed(null));
    await app.user.click(fee());
    await app.user.click(saveButton());
    await screen.findByText('Saved.');
    const rows = await app.query<{ id: string | null }>(stored);
    expect(rows[0]?.id).not.toBeNull();
    await app.go('/plan/loans/loan-1/edit');
    await waitFor(() => {
      expect(fee().getAttribute('aria-pressed')).toBe('true');
    });
  });

  it('pressed again is cleared and saved as null', async () => {
    const app = await open(seed(null));
    await app.user.click(fee());
    await app.user.click(fee());
    expect(fee().getAttribute('aria-pressed')).toBe('false');
    await app.user.type(screen.getByLabelText('Loan name'), ' 2');
    await app.user.click(saveButton());
    await screen.findByText('Saved.');
    expect(await app.query(stored)).toEqual([{ id: null }]);
  });

  it('cleared while a payment has interest: the text, and Save is off (24)', async () => {
    const app = await open([...seed(fees.id), ...payment]);
    const chip = screen.getByRole('button', { name: 'Bank fees' });
    expect(chip.getAttribute('aria-pressed')).toBe('true');
    await app.user.click(chip);
    expect(
      screen.getByText('This loan has interest or fees, so it needs a category.'),
    ).toBeTruthy();
    expect((saveButton() as HTMLButtonElement).disabled).toBe(true);
    expect(await app.query(stored)).toEqual([{ id: 'cat-fee' }]);
  });
});
