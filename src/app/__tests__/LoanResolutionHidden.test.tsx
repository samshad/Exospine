import { entrySeed, testEntry } from '@/db/testing';
import { loanStatement, testLoan } from '@/db/testing/loan-fixture';
import { type CivilDate, type LoanId } from '@/domain';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

describe('Resolution on a loan row', () => {
  it('shows Mark paid but no Skip on a waiting Installment (M3.3c F4)', async () => {
    const waiting = testEntry({
      id: 'w1' as never,
      kind: 'loan-payment',
      loanId: 'l-car',
      categoryId: null,
      status: 'scheduled',
      occurredOn: '2026-12-20' as CivilDate,
      dueOn: '2026-12-20' as CivilDate,
      scheduleKind: 'upcoming',
    });
    renderApp({
      path: '/entries/w1',
      start: memoryStart([
        ...ONBOARDED,
        loanStatement(testLoan({ id: 'l-car' as LoanId, name: 'Car loan', direction: 'borrowed' })),
        ...entrySeed([waiting]),
      ]),
    });
    const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
    await within(dialog).findByLabelText('Amount');
    expect(within(dialog).getByText('Waiting to be paid')).toBeVisible();
    expect(within(dialog).getByRole('button', { name: 'Mark paid' })).toBeVisible();
    expect(within(dialog).queryByRole('button', { name: 'Skip' })).toBeNull();
  });
});
