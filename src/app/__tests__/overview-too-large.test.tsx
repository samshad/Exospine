import { entrySeed, testEntry } from '@/db/testing';
import type { EntryId } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';
import { huge, TOO_LARGE } from './helpers/too-large-data';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-13T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

function open(entries: ReturnType<typeof huge>[]) {
  const rendered = renderApp({ path: '/overview', seed: [...ONBOARDED, ...entrySeed(entries)] });
  return { ...rendered, user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }) };
}

describe('Overview too large', () => {
  it('shows Too large to show on the Balance tile and the cash-flow figures, the rest as usual, and one notice', async () => {
    open([huge('big-a'), huge('big-b'), testEntry({ id: 'small' as EntryId, title: 'Small' })]);
    const flow = await screen.findByRole('region', { name: 'December cash flow' });
    await waitFor(() => {
      expect(within(flow).getAllByText(TOO_LARGE).length).toBeGreaterThan(0);
    });
    // Income is zero here, so it stays a normal amount; Expense and Net are too large.
    expect(within(flow).getAllByText(TOO_LARGE)).toHaveLength(2);
    expect(within(flow).getByText('$0.00 CAD')).toBeInTheDocument();
    const balances = screen.getByRole('heading', { name: 'Balances' }).parentElement?.parentElement;
    if (!balances) throw new Error('no Balances section');
    expect(within(balances).getAllByText(TOO_LARGE)).toHaveLength(1);
    expect(within(balances).getByText('1 active account')).toBeInTheDocument();
    expect(
      screen.getAllByRole('status').filter((n) => /too large/i.test(n.textContent)),
    ).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'Show largest amounts' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Recent Activity' })).toBeInTheDocument();
  });

  it('shows no notice when every amount fits', async () => {
    open([testEntry({ id: 'small' as EntryId, title: 'Small' })]);
    await screen.findByRole('region', { name: 'December cash flow' });
    expect(screen.queryByRole('link', { name: 'Show largest amounts' })).not.toBeInTheDocument();
    expect(screen.queryByText(TOO_LARGE)).not.toBeInTheDocument();
  });

  it('opens Entries sorted by Largest amount from the notice', async () => {
    const { user, router } = open([huge('big-a'), huge('big-b')]);
    await user.click(await screen.findByRole('link', { name: 'Show largest amounts' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/entries');
    });
    expect(new URLSearchParams(router.state.location.search).get('sort')).toBe('largest');
  });

  it('clears the notice and shows the totals after the Entry is fixed', async () => {
    const { user, router } = open([huge('big-a'), huge('big-b')]);
    await user.click(await screen.findByRole('link', { name: 'Show largest amounts' }));
    await user.click(await screen.findByRole('button', { name: /big-a/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
    const amount = await within(dialog).findByLabelText('Amount');
    await user.clear(amount);
    await user.type(amount, '12.00');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Edit entry' })).not.toBeInTheDocument();
    });
    await router.navigate('/overview');
    await screen.findByRole('region', { name: 'December cash flow' });
    await waitFor(() => {
      expect(screen.queryByText(TOO_LARGE)).not.toBeInTheDocument();
    });
    expect(screen.queryByRole('link', { name: 'Show largest amounts' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
  });
});
