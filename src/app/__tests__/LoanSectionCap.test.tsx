import { entrySeed, testEntry } from '@/db/testing';
import { loanStatement, testLoan } from '@/db/testing/loan-fixture';
import { type CategoryId, DEFAULT_ACCOUNT_ID, type LoanId } from '@/domain';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const CAR = testLoan({
  id: 'l-car' as LoanId,
  name: 'Car loan',
  direction: 'borrowed',
  principal: 10000 as never,
});
const PAID = testEntry({
  kind: 'loan-payment',
  loanId: 'l-car',
  categoryId: null,
  amount: 9500 as never,
});

async function openNew(seed = [loanStatement(CAR), ...entrySeed([PAID])]) {
  renderApp({ path: '/entries/new', start: memoryStart([...ONBOARDED, ...seed]) });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const dialog = await screen.findByRole('dialog', { name: 'New entry' });
  await within(dialog).findByLabelText('Amount');
  return { user, dialog };
}

async function link(user: ReturnType<typeof userEvent.setup>, dialog: HTMLElement, amount: string) {
  await user.type(within(dialog).getByLabelText('Amount'), amount);
  await user.click(within(dialog).getByRole('button', { name: 'Groceries' }));
  await user.click(await within(dialog).findByRole('combobox', { name: 'Loan' }));
  await user.click(await screen.findByRole('option', { name: 'Car loan' }));
  await user.click(within(dialog).getByRole('button', { name: 'Save' }));
}

describe('Loan payment caps in the Entry editor', () => {
  it('refuses a payment above what is left, with the cap text, and saves nothing', async () => {
    const { user, dialog } = await openNew();
    await link(user, dialog, '60');
    expect(
      await within(dialog).findByText(
        'Only $5.00 CAD is left on Car loan, so this payment can be at most $5.00 CAD.',
      ),
    ).toBeVisible();
    expect(screen.getByRole('dialog', { name: 'New entry' })).toBeVisible();
  });

  it('asks on an Account Loan whether the rest is interest, in place of the cap text (85)', async () => {
    const { user, dialog } = await openNew([
      loanStatement({
        ...CAR,
        startMode: 'account',
        accountId: DEFAULT_ACCOUNT_ID,
        interestCategoryId: 'cat-other-expense' as CategoryId,
      }),
      ...entrySeed([PAID]),
    ]);
    await link(user, dialog, '60');
    expect(within(dialog).getByRole('combobox', { name: 'Loan' })).toHaveAccessibleDescription(
      /^Only \$5\.00( CAD)? left\. Is the other \$55\.00( CAD)? interest or fees\?$/,
    );
    expect(
      within(dialog).getByRole('button', { name: 'Yes, count it as interest or fees' }),
    ).toBeVisible();
    expect(within(dialog).queryByText(/can be at most/)).toBeNull();
  });

  it('leaves a settled Loan out of the picker (owner decision 9)', async () => {
    const { user, dialog } = await openNew([
      loanStatement(CAR),
      ...entrySeed([{ ...PAID, amount: 10000 as never }]),
    ]);
    await user.type(within(dialog).getByLabelText('Amount'), '5');
    await user.click(within(dialog).getByRole('button', { name: 'Groceries' }));
    expect(within(dialog).queryByRole('combobox', { name: 'Loan' })).toBeNull();
  });
});
