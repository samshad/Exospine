import {
  accountStatement,
  entrySeed,
  testAccount,
  testEntry,
  testTransferHalf,
} from '@/db/testing';
import type { Statement } from '@/db';
import type { AccountId, BookId, CivilDate, EntryId, MinorUnits } from '@/domain';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { ONBOARDED, renderApp } from './helpers/render-app';

const day = (value: string) => value as CivilDate;
const id = (value: string) => value as EntryId;

beforeEach(() => {
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
  window.sessionStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
  act(() => {
    useBookScopeStore.setState({ scope: { kind: 'all' } });
  });
});

const ARCHIVE: Statement = accountStatement(
  testAccount({ id: 'old' as AccountId, name: 'Old card', sortOrder: 6, isClosed: true }),
);
const half = (idValue: string, direction: 'outflow' | 'inflow', account: string) =>
  testTransferHalf({
    id: id(idValue),
    transferGroup: 'g1',
    direction,
    accountId: account as AccountId,
    amount: 2500 as MinorUnits,
    occurredOn: day('2026-12-09'),
  });

const ledger = (): Statement[] => [
  ...ONBOARDED,
  ARCHIVE,
  accountStatement(testAccount({ id: 'bank' as AccountId, name: 'Bank' })),
  ...entrySeed([
    testEntry({ id: id('a'), title: 'Costco run', occurredOn: day('2026-12-12') }),
    testEntry({ id: id('b'), title: 'Salary', occurredOn: day('2026-12-11') }),
    testEntry({ id: id('c'), title: 'Lunch', occurredOn: day('2026-12-10') }),
    half('out', 'outflow', 'default'),
    half('in', 'inflow', 'bank'),
    testEntry({
      id: id('d'),
      title: 'Old dinner',
      accountId: 'old' as AccountId,
      occurredOn: day('2026-12-01'),
    }),
  ]),
];

const tick = (title: string) => screen.findByRole('checkbox', { name: `Select ${title}` });

describe('Entries list selection', () => {
  it('ticks rows, picks a Shift range, and counts a Transfer once on Select all', async () => {
    const user = userEvent.setup();
    renderApp({ path: '/entries', seed: ledger() });
    await user.click(await tick('Costco run'));
    expect(await screen.findByText('1 selected')).toBeInTheDocument();
    await user.keyboard('{Shift>}');
    await user.click(await tick('Lunch'));
    await user.keyboard('{/Shift}');
    expect(await screen.findByText('3 selected')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Select all' }));
    expect(await screen.findByText(/^5 selected/)).toBeInTheDocument();
  });

  it('toggles a row on tap while a selection exists, and Edit opens the one selected', async () => {
    const user = userEvent.setup();
    renderApp({ path: '/entries', seed: ledger() });
    await user.click(await tick('Costco run'));
    await user.click(await screen.findByRole('button', { name: /Salary/ }));
    expect(await screen.findByText('2 selected')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('button', { name: 'Edit' })).toBeDisabled();
    // D18: a visible muted line, tied to the button, only while 2+ are selected.
    expect(screen.getByRole('button', { name: 'Edit' })).toHaveAccessibleDescription(
      'Select 1 entry to edit',
    );
    expect(screen.getByText('Select 1 entry to edit')).toBeVisible();
    await user.click(await screen.findByRole('button', { name: /Salary/ }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Edit' })).toBeEnabled();
    });
    expect(screen.queryByText('Select 1 entry to edit')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('clears on Escape and on Clear', async () => {
    const user = userEvent.setup();
    renderApp({ path: '/entries', seed: ledger() });
    await user.click(await tick('Costco run'));
    expect(await screen.findByText('1 selected')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByText('1 selected')).toBeNull();
    });
    await user.click(await tick('Costco run'));
    await user.click(await screen.findByRole('button', { name: 'Clear' }));
    await waitFor(() => {
      expect(screen.queryByText('1 selected')).toBeNull();
    });
  });

  it('clears when the search changes', async () => {
    const user = userEvent.setup();
    renderApp({ path: '/entries', seed: ledger() });
    await user.click(await tick('Costco run'));
    expect(await screen.findByText('1 selected')).toBeInTheDocument();
    await user.type(
      screen.getByPlaceholderText('Search by name, note, account, or category…'),
      'Lunch',
    );
    await waitFor(() => {
      expect(screen.queryByText('1 selected')).toBeNull();
    });
  });

  it('clears when the Book scope changes, and stays clear on switching back', async () => {
    const user = userEvent.setup();
    renderApp({ path: '/entries', seed: ledger() });
    await user.click(await tick('Costco run'));
    expect(await screen.findByText('1 selected')).toBeInTheDocument();
    act(() => {
      useBookScopeStore.setState({ scope: { kind: 'one', bookId: 'home' as BookId } });
    });
    await waitFor(() => {
      expect(screen.queryByText('1 selected')).toBeNull();
    });
    act(() => {
      useBookScopeStore.setState({ scope: { kind: 'all' } });
    });
    expect(await tick('Costco run')).not.toBeChecked();
    expect(screen.queryByText('1 selected')).toBeNull();
  });

  it('shows the archive note and Copy only for a Closed Account Standard Entry', async () => {
    const user = userEvent.setup();
    renderApp({ path: '/entries', seed: ledger() });
    await user.click(await tick('Costco run'));
    expect(await screen.findByText('1 selected')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Copy to account…' })).toBeNull();
    expect(screen.queryByText(/Includes closed accounts/)).toBeNull();
    await user.click(await tick('Old dinner'));
    expect(await screen.findByText('2 selected · Includes closed accounts')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Copy to account…' })).toBeInTheDocument();
  });

  it('counts a lone Transfer half once, ticked or reached by Select all', async () => {
    const user = userEvent.setup();
    const chq: Statement = accountStatement(
      testAccount({ id: 'chq' as AccountId, name: 'Chequing', last4: '1234' }),
    );
    const seed = [
      ...ONBOARDED,
      chq,
      ...entrySeed([half('out', 'outflow', 'default'), half('in', 'inflow', 'chq')]),
    ];
    renderApp({ path: '/entries?account=chq', seed });
    const box = await screen.findByRole('checkbox', { name: /^Select / });
    await user.click(box);
    expect(await screen.findByText('1 selected')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Select all' }));
    await waitFor(() => {
      expect(screen.getByText('1 selected')).toBeInTheDocument();
    });
    expect(screen.getByRole('checkbox', { name: /^Select / })).toBeChecked();
  });
});
