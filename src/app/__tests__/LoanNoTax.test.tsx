import { type StartupResult } from '@/db';
import { entrySeed, testEntry } from '@/db/testing';
import { loanStatement, testLoan } from '@/db/testing/loan-fixture';
import { type LoanId } from '@/domain';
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

describe('Loan rows carry no tax', () => {
  it('stores no tax on a loan row, even one that held a tax', async () => {
    const opened: Extract<StartupResult, { kind: 'ready' }>['database'][] = [];
    const base = memoryStart([
      ...ONBOARDED,
      loanStatement(
        testLoan({
          id: 'l-car' as LoanId,
          name: 'Car loan',
          direction: 'borrowed',
          principal: 10000 as never,
          countedCategoryId: 'cat-transport' as never,
        }),
      ),
      ...entrySeed([
        testEntry({
          id: 'p1' as never,
          kind: 'loan-payment',
          loanId: 'l-car',
          categoryId: 'cat-transport' as never,
          amount: 2000 as never,
          taxRateId: 't1',
          taxLabel: 'GST',
          taxAmount: 95 as never,
        }),
      ]),
    ]);
    renderApp({
      path: '/entries/p1',
      start: async () => {
        const result = await base();
        if (result.kind === 'ready') opened.push(result.database);
        return result;
      },
    });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
    const amount = await within(dialog).findByLabelText('Amount');
    await user.clear(amount);
    await user.type(amount, '30');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(async () => {
      expect(
        await opened[0]?.client.query(
          'SELECT amount, tax_rate_id, tax_label, tax_amount, tax_is_manual FROM entries',
        ),
      ).toEqual([
        { amount: 3000, tax_rate_id: null, tax_label: null, tax_amount: null, tax_is_manual: 0 },
      ]);
    });
  });
});
