import { type Statement, type StartupResult } from '@/db';
import { entrySeed, testEntry } from '@/db/testing';
import { loanStatement, testLoan } from '@/db/testing/loan-fixture';
import { type CivilDate, DEFAULT_ACCOUNT_ID, type LoanId } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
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
  countedCategoryId: 'cat-transport' as never,
});
const WAITING = testEntry({
  id: 'w1' as never,
  kind: 'loan-payment',
  loanId: 'l-car',
  categoryId: 'cat-transport' as never,
  amount: 3000 as never,
  status: 'scheduled',
  occurredOn: '2026-12-20' as CivilDate,
  dueOn: '2026-12-20' as CivilDate,
  scheduleKind: 'upcoming',
});
const PAYMENT = testEntry({
  id: 'p1' as never,
  kind: 'loan-payment',
  loanId: 'l-car',
  categoryId: 'cat-transport' as never,
  amount: 2000 as never,
});

async function open(rows: readonly ReturnType<typeof testEntry>[], loan = CAR) {
  const opened: Extract<StartupResult, { kind: 'ready' }>['database'][] = [];
  const base = memoryStart([
    ...ONBOARDED,
    loanStatement(loan),
    ...entrySeed(rows),
  ] as readonly Statement[]);
  renderApp({
    path: `/entries/${rows[0]?.id ?? ''}`,
    start: async () => {
      const result = await base();
      if (result.kind === 'ready') opened.push(result.database);
      return result;
    },
  });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
  await within(dialog).findByLabelText('Amount');
  const amounts = () =>
    opened[0]?.client.query<{ amount: number; kind: string }>(
      'SELECT amount, kind FROM entries ORDER BY id',
    ) ?? Promise.resolve([]);
  const stored = () =>
    opened[0]?.client.query<{ interest: number | null }>(
      'SELECT loan_interest_amount AS interest FROM entries ORDER BY id',
    ) ?? Promise.resolve([]);
  return { user, dialog, amounts, stored };
}

describe('Editing a saved loan row', () => {
  it('saves a changed payment amount within what is left and keeps it a Loan payment', async () => {
    const { user, dialog, amounts } = await open([PAYMENT]);
    const amount = within(dialog).getByLabelText('Amount');
    await user.clear(amount);
    await user.type(amount, '30');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(async () => {
      expect(await amounts()).toEqual([{ amount: 3000, kind: 'loan-payment' }]);
    });
  });

  it('moves the difference of a payment edit onto the last waiting Installment (story 101)', async () => {
    const { user, dialog, amounts } = await open([PAYMENT, WAITING]);
    const amount = within(dialog).getByLabelText('Amount');
    await user.clear(amount);
    await user.type(amount, '30');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(async () => {
      expect(await amounts()).toEqual([
        { amount: 3000, kind: 'loan-payment' },
        { amount: 2000, kind: 'loan-payment' },
      ]);
    });
  });

  it('refuses a forgiveness above what is left with the forgive cap text', async () => {
    const forgiven = { ...PAYMENT, kind: 'loan-forgiveness' as const };
    const { user, dialog, amounts } = await open([forgiven]);
    const amount = within(dialog).getByLabelText('Amount');
    await user.clear(amount);
    await user.type(amount, '150');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(
      await within(dialog).findByText(
        'Only $80.00 CAD is left on Car loan, so this can forgive at most $100.00 CAD.',
      ),
    ).toBeVisible();
    expect(await amounts()).toEqual([{ amount: 2000, kind: 'loan-forgiveness' }]);
  });

  it('locks a waiting Installment with the Loan page text (story 101)', async () => {
    const { dialog } = await open([WAITING]);
    expect(await within(dialog).findByText('Change this on the Loan page.')).toBeVisible();
    expect(within(dialog).getByLabelText('Amount')).toBeDisabled();
    expect(within(dialog).queryByRole('button', { name: 'Save' })).toBeNull();
  });

  it('refuses an amount above the limit with the cap text', async () => {
    const { user, dialog, amounts } = await open([PAYMENT]);
    const amount = within(dialog).getByLabelText('Amount');
    await user.clear(amount);
    await user.type(amount, '150');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(
      await within(dialog).findByText(
        'Only $80.00 CAD is left on Car loan, so this payment can be at most $100.00 CAD.',
      ),
    ).toBeVisible();
    expect(await amounts()).toEqual([{ amount: 2000, kind: 'loan-payment' }]);
  });

  /** An Account Loan of 833.33, and its payments of 880.00. */
  const account = (principal: number) => ({
    ...CAR,
    principal: principal as never,
    startMode: 'account' as const,
    accountId: DEFAULT_ACCOUNT_ID,
    countedCategoryId: null,
    interestCategoryId: 'cat-other-expense' as never,
  });
  const interestRow = (id: string, amount: number, interest: number | null) =>
    testEntry({
      id: id as never,
      kind: 'loan-payment',
      loanId: 'l-car',
      categoryId: interest === null ? null : ('cat-other-expense' as never),
      amount: amount as never,
      loanInterestAmount: interest as never,
    });
  const figures = async (app: Awaited<ReturnType<typeof open>>) =>
    (await app.amounts()).map((row) => row.amount);

  it('asks when the interest is cleared above what fits; the button puts it back, and only Save writes (85)', async () => {
    const app = await open([interestRow('p1', 88000, 4667)], account(83333));
    const { user, dialog } = app;
    const field = within(dialog).getByLabelText('Interest or fees in this payment');
    await user.clear(field);
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(
      await within(dialog).findByText(
        /^Only \$833\.33( CAD)? left\. Is the other \$46\.67( CAD)? interest or fees\?$/,
      ),
    ).toBeVisible();
    await user.click(
      within(dialog).getByRole('button', { name: 'Yes, count it as interest or fees' }),
    );
    expect(field).toHaveValue('46.67');
    expect(field).toHaveFocus();
    expect(within(dialog).queryByText(/interest or fees\?$/)).toBeNull();
    expect(await app.stored()).toEqual([{ interest: 4667 }]);
    await user.clear(field);
    await user.type(field, '50');
    expect(await app.stored()).toEqual([{ interest: 4667 }]);
  });

  it('refuses with the cap text to clear the interest of an interest-only payment on a Settled Loan', async () => {
    const app = await open(
      [interestRow('p1', 88000, 88000), interestRow('p2', 100000, null)],
      account(100000),
    );
    const { user, dialog } = app;
    await user.clear(within(dialog).getByLabelText('Interest or fees in this payment'));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(
      await within(dialog).findByText(
        /^Only \$0\.00( CAD)? is left on Car loan, so this payment can be at most \$0\.00( CAD)?\.$/,
      ),
    ).toBeVisible();
    expect(
      within(dialog).queryByRole('button', { name: 'Yes, count it as interest or fees' }),
    ).toBeNull();
    expect(await app.stored()).toEqual([{ interest: 88000 }, { interest: null }]);
    expect(await figures(app)).toEqual([88000, 100000]);
  });

  it('shows the Loan page text on a Principal row', async () => {
    const principal = testEntry({
      id: 'p0' as never,
      kind: 'loan-principal',
      loanId: 'l-car',
      categoryId: null,
      amount: 10000 as never,
    });
    const { dialog } = await open([principal]);
    expect(await within(dialog).findByText('Change this on the Loan page.')).toBeVisible();
  });
});
