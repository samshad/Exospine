import { loanStatement, testLoan } from '@/db/testing';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { CAR, OLD, ROWS } from './helpers/manage-loans-setup';
import { ONBOARDED, renderApp } from './helpers/render-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
  useBookScopeStore.setState({ scope: { kind: 'all' } });
});

const open = (path: string, loans = [CAR, OLD]) =>
  renderApp({ path, seed: [...ONBOARDED, ...loans.map(loanStatement), ...ROWS] });

describe('Manage loans routes (story 59)', () => {
  it('opens Manage at /plan/loans/manage, not the Loan page for an id "manage"', async () => {
    open('/plan/loans/manage');
    expect(await screen.findByRole('heading', { name: 'Manage goals & loans' })).toBeVisible();
    expect(screen.queryByText('This loan no longer exists.')).toBeNull();
  });

  it('still opens a Loan page at /plan/loans/<id>', async () => {
    open('/plan/loans/l-car');
    expect(await screen.findByRole('heading', { name: 'Car loan' })).toBeVisible();
  });

  it('keeps Manage behind the New loan dialog', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    open('/plan/loans/manage');
    await user.click(await screen.findByRole('link', { name: 'New loan' }));
    expect(await screen.findByRole('dialog', { name: 'New loan' })).toBeVisible();
    expect(
      screen.getByRole('heading', { name: 'Manage goals & loans', hidden: true }),
    ).toBeInTheDocument();
  });
});

describe('Loans with only archived Loans (story 59)', () => {
  it('the Loans list does not say "No loans yet" and points to Manage', async () => {
    open('/plan/loans', [OLD]);
    const link = await screen.findByRole('link', { name: 'Edit goals & loans' });
    expect(link).toHaveAttribute('href', '/plan/loans/manage');
    expect(screen.queryByText('No loans yet')).toBeNull();
  });

  it('the Plan Loans section does not say "No loans yet" either', async () => {
    open('/plan', [testLoan({ ...OLD })]);
    const region = await screen.findByRole('region', { name: 'Loans' });
    await within(region).findByRole('link', { name: 'Edit goals & loans' });
    expect(region).not.toHaveTextContent('No loans yet');
  });
});
