import { entrySeed, loanStatement, testLoan } from '@/db/testing';
import type { LoanId } from '@/domain';
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { loanRow } from './helpers/loan-seed';
import { ONBOARDED, renderApp } from './helpers/render-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-01T03:58:00Z')); // Nov 30, 23:58 in Halifax
});
afterEach(() => {
  vi.useRealTimers();
});

describe('Loans list across local midnight (plan §3 rule 4)', () => {
  it('keeps its cards, totals, filter and search when the day changes', async () => {
    const car = testLoan({ id: 'l-car' as LoanId, name: 'Car loan', direction: 'borrowed' });
    const bike = testLoan({ id: 'l-bike' as LoanId, name: 'Bike loan', direction: 'borrowed' });
    renderApp({
      path: '/plan/loans?filter=borrowed',
      seed: [
        ...ONBOARDED,
        loanStatement(car),
        loanStatement(bike),
        ...entrySeed([
          loanRow('p1', car.id, 'loan-principal', 500000),
          loanRow('p2', bike.id, 'loan-principal', 30000),
        ]),
      ],
    });
    await screen.findByRole('link', { name: /Car loan/ });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime.bind(vi) });
    await user.type(screen.getByRole('textbox', { name: 'Search loans...' }), 'Car');
    expect(screen.queryByRole('link', { name: /Bike loan/ })).not.toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(2 * 60 * 1000);
    });
    expect(screen.getByRole('link', { name: /Car loan/ })).toBeVisible();
    expect(screen.getByText('To pay')).toBeVisible();
    expect(screen.getByRole('textbox', { name: 'Search loans...' })).toHaveValue('Car');
    expect(screen.getByRole('radio', { name: 'Borrowed' })).toBeChecked();
    expect(screen.queryByRole('link', { name: /Bike loan/ })).not.toBeInTheDocument();
  });
});
