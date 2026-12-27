import { type Statement, type StartupResult } from '@/db';
import { entrySeed, testEntry } from '@/db/testing';
import { loanStatement, testLoan } from '@/db/testing/loan-fixture';
import { type CivilDate, type LoanId } from '@/domain';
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

async function open(rows: readonly ReturnType<typeof testEntry>[]) {
  const opened: Extract<StartupResult, { kind: 'ready' }>['database'][] = [];
  const base = memoryStart([
    ...ONBOARDED,
    loanStatement(CAR),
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
  return { user, dialog, amounts };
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
