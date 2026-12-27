import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import { screen, waitFor } from '@testing-library/react';
import { act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { CAR, ROWS } from './helpers/manage-loans-setup';
import { loanStatement } from '@/db/testing';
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

const open = (path: string, from = '/plan') =>
  renderApp({
    path,
    from,
    seed: [...ONBOARDED, goalStatement(testGoal({ name: 'Holiday' })), loanStatement(CAR), ...ROWS],
  });
const radio = (name: string) => screen.findByRole('radio', { name });

describe('Manage tabs: Goals | Loans (story 59)', () => {
  it('shows the switch with the matching tab checked on each page', async () => {
    const { router } = open('/plan/goals');
    expect(await screen.findByRole('radiogroup', { name: 'Manage list' })).toBeVisible();
    expect(await radio('Goals')).toBeChecked();
    expect(await radio('Loans')).not.toBeChecked();
    await act(() => router.navigate('/plan/loans/manage'));
    expect(await radio('Loans')).toBeChecked();
    expect(await radio('Goals')).not.toBeChecked();
  });

  it('switches address, list and New button, and clears the search', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const { router } = open('/plan/goals');
    expect(await screen.findByRole('link', { name: 'New goal' })).toBeVisible();
    await user.type(screen.getByRole('textbox', { name: 'Search goals...' }), 'zzz');
    await user.click(await radio('Loans'));
    expect(await screen.findByRole('link', { name: 'New loan' })).toBeVisible();
    expect(router.state.location.pathname).toBe('/plan/loans/manage');
    expect(screen.getByRole('textbox', { name: 'Search loans...' })).toHaveValue('');
    await user.click(await radio('Goals'));
    expect(await screen.findByRole('link', { name: 'New goal' })).toBeVisible();
    expect(screen.getByRole('textbox', { name: 'Search goals...' })).toHaveValue('');
  });

  it('replaces the entry, so Back leaves Manage instead of stacking switches', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const { router } = open('/plan/goals', '/plan');
    await user.click(await radio('Loans'));
    await screen.findByRole('link', { name: 'New loan' });
    await user.click(await radio('Goals'));
    await screen.findByRole('link', { name: 'New goal' });
    await act(() => router.navigate(-1));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/plan');
    });
  });

  it('wraps at narrow widths so nothing is hidden', async () => {
    open('/plan/loans/manage');
    const group = await screen.findByRole('radiogroup', { name: 'Manage list' });
    expect(group.parentElement).toHaveClass('flex-wrap');
  });
});
