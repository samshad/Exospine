import { entrySeed } from '@/db/testing';
import { DEFAULT_ACCOUNT_ID } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';
import { huge, notices, TOO_LARGE } from './helpers/too-large-data';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const NOTICE_LINK = 'Show largest amounts';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-13T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

function open(path: string) {
  const rendered = renderApp({
    path,
    seed: [...ONBOARDED, ...entrySeed([huge('big-a'), huge('big-b')])],
  });
  return { ...rendered, user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }) };
}

describe('Accounts too large', () => {
  it('loads the Accounts list with Too large to show on one card and one notice', async () => {
    open('/accounts');
    const card = (await screen.findByRole('heading', { name: 'Cash' })).closest('li');
    if (card === null) throw new Error('card not found');
    expect(within(card).getByText(TOO_LARGE)).toBeInTheDocument();
    expect(notices()).toHaveLength(1);
    expect(screen.getByRole('link', { name: NOTICE_LINK })).toBeInTheDocument();
  });

  it('loads Account details with Too large to show in the balance, totals, breakdown and day Net, and one notice', async () => {
    open(`/accounts/${DEFAULT_ACCOUNT_ID}`);
    await screen.findByRole('heading', { name: 'Cash', level: 1 });
    await screen.findByRole('region', { name: 'Categories' });
    await waitFor(() => {
      expect(screen.getAllByText(TOO_LARGE).length).toBeGreaterThanOrEqual(4);
    });
    const balance = screen.getByText('Balance').parentElement;
    if (balance === null) throw new Error('no balance');
    expect(within(balance).getByText(TOO_LARGE)).toBeInTheDocument();
    for (const label of ['Expense', 'Net']) {
      const total = screen.getByText(label, { selector: 'dt' }).parentElement;
      if (total === null) throw new Error('no total');
      expect(within(total).getByText(TOO_LARGE)).toBeInTheDocument();
    }
    const income = screen.getByText('Income', { selector: 'dt' }).parentElement;
    if (income === null) throw new Error('no income');
    expect(within(income).getByText('$0.00 CAD')).toBeInTheDocument();
    const categories = screen.getByRole('region', { name: 'Categories' });
    expect(within(categories).getByText(TOO_LARGE)).toBeInTheDocument();
    const entries = screen.getByRole('region', { name: 'Entries' });
    expect(within(entries).getAllByText(TOO_LARGE).length).toBeGreaterThanOrEqual(1);
    expect(notices()).toHaveLength(1);
    expect(screen.getByRole('link', { name: NOTICE_LINK })).toBeInTheDocument();
  });

  it('clears both after the Entry is deleted', async () => {
    const { user, router } = open('/accounts');
    await screen.findByRole('link', { name: NOTICE_LINK });
    await router.navigate(`/accounts/${DEFAULT_ACCOUNT_ID}`);
    await screen.findByRole('region', { name: 'Categories' });
    await screen.findByRole('link', { name: NOTICE_LINK });
    await router.navigate('/entries/big-a');
    const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
    await within(dialog).findByLabelText('Amount');
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));
    await screen.findByText('Entry deleted');
    await router.navigate('/accounts');
    const card = (await screen.findByRole('heading', { name: 'Cash' })).closest('li');
    if (card === null) throw new Error('card not found');
    await waitFor(() => {
      expect(within(card).queryByText(TOO_LARGE)).not.toBeInTheDocument();
    });
    expect(screen.queryByRole('link', { name: NOTICE_LINK })).not.toBeInTheDocument();
    await router.navigate(`/accounts/${DEFAULT_ACCOUNT_ID}`);
    await screen.findByRole('region', { name: 'Categories' });
    await waitFor(() => {
      expect(screen.queryByText(TOO_LARGE)).not.toBeInTheDocument();
    });
    expect(screen.queryByRole('link', { name: NOTICE_LINK })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
  });
});
