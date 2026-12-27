import { modalState } from '@/shared/lib/modal-route';
import { moneyText } from '@/test/money-text';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

describe('Account stats after saving an Entry', () => {
  it('updates the Accounts list that stays open behind the editor', async () => {
    const { router } = renderApp({ path: '/accounts', seed: ONBOARDED });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    expect(await screen.findByText('0 recorded entries')).toBeInTheDocument();
    await act(() => router.navigate('/entries/new', { state: modalState(router.state.location) }));
    const dialog = await screen.findByRole('dialog', { name: 'New entry' });
    await user.type(await within(dialog).findByLabelText('Amount'), '15.70');
    await user.click(within(dialog).getByRole('button', { name: 'Groceries' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'New entry' })).not.toBeInTheDocument();
    });
    expect(router.state.location.pathname).toBe('/accounts');
    expect(await screen.findByText('1 recorded entry')).toBeInTheDocument();
    expect(screen.getByText(moneyText('−$15.70 CAD'))).toBeInTheDocument();
  });
});
