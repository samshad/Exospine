import type { Statement } from '@/db';
import { entrySeed, testEntry } from '@/db/testing';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { ONBOARDED, renderApp } from './helpers/render-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const WELCOME = /Start with what you have\./;
const BUSINESS: Statement = {
  sql: `INSERT INTO books (id, name, kind, created_at, updated_at)
    VALUES ('biz', 'Acme', 'business', 0, 0)`,
};

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-13T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
  act(() => {
    useBookScopeStore.setState({ scope: { kind: 'all' } });
  });
});

describe('Overview welcome card', () => {
  it('shows on an empty Ledger with its two buttons', async () => {
    renderApp({ path: '/overview', seed: ONBOARDED });
    expect(await screen.findByText(WELCOME)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Add an Account' })).toHaveAttribute(
      'href',
      '/accounts/new',
    );
    const card = screen.getByRole('region', { name: 'Welcome' });
    expect(within(card).getByRole('link', { name: '+ New Entry' })).toHaveAttribute(
      'href',
      '/entries/new',
    );
  });

  it('opens the Add Account editor over Overview', async () => {
    renderApp({ path: '/overview', seed: ONBOARDED });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.click(await screen.findByRole('link', { name: 'Add an Account' }));
    expect(await screen.findByRole('dialog', { name: 'Add account' })).toBeInTheDocument();
  });

  it('is gone once an Entry exists', async () => {
    renderApp({
      path: '/overview',
      seed: [...ONBOARDED, ...entrySeed([testEntry()])],
    });
    expect(await screen.findByRole('heading', { name: 'Your Money Overview' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Recent Activity' })).toBeInTheDocument();
    expect(screen.queryByText(WELCOME)).toBeNull();
  });

  it('is gone after adding an Account with a starting balance', async () => {
    renderApp({ path: '/overview', seed: ONBOARDED });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.click(await screen.findByRole('link', { name: 'Add an Account' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add account' });
    await user.type(within(dialog).getByLabelText('Name'), 'Chequing');
    await user.type(within(dialog).getByLabelText('Current balance (optional)'), '250');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('heading', { name: 'Recent Activity' })).toBeInTheDocument();
    expect(screen.queryByText(WELCOME)).toBeNull();
  });

  it('stays hidden for an empty Business Book while other Books have Entries', async () => {
    renderApp({
      path: '/overview',
      seed: [...ONBOARDED, BUSINESS, ...entrySeed([testEntry()])],
    });
    await screen.findByText('Scope: All Books');
    act(() => {
      useBookScopeStore.setState({ scope: { kind: 'all-except', bookId: 'home' as never } });
    });
    expect(await screen.findByText('Scope: Acme')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Recent Activity' })).toBeInTheDocument();
    expect(screen.queryByText(WELCOME)).toBeNull();
  });
});
