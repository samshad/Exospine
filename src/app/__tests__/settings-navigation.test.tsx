import type { Statement } from '@/db';
import { accountStatement, entrySeed, testAccount, testEntry } from '@/db/testing';
import type { AccountId, BookId, CivilDate, CurrencyCode, EntryId, MinorUnits } from '@/domain';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';

const XYZ = 'XYZ' as CurrencyCode;

const CUSTOM_FORMATTING_SEED: readonly Statement[] = [
  ...ONBOARDED,
  {
    sql: 'INSERT INTO synced_settings (key, value, updated_at) VALUES (?, ?, ?)',
    params: ['customNumberFormat', 'true', 1],
  },
  {
    sql: 'INSERT INTO synced_settings (key, value, updated_at) VALUES (?, ?, ?)',
    params: ['thousandsSeparator', '.', 1],
  },
  {
    sql: 'INSERT INTO synced_settings (key, value, updated_at) VALUES (?, ?, ?)',
    params: ['decimalSeparator', ',', 1],
  },
  {
    sql: 'INSERT INTO synced_settings (key, value, updated_at) VALUES (?, ?, ?)',
    params: ['symbolFirst', 'false', 1],
  },
  {
    sql: `INSERT INTO custom_currencies (id, code, name, symbol, exponent, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?)`,
    params: ['cc-xyz', 'XYZ', 'Example Coin', 'X', 2, 1, 1],
  },
  accountStatement(
    testAccount({
      id: 'acc-xyz' as AccountId,
      name: 'Coin Wallet',
      type: 'cash',
      last4: '',
      currency: XYZ,
      colour: 0,
    }),
  ),
  ...entrySeed([
    testEntry({
      id: 'entry-xyz' as EntryId,
      accountId: 'acc-xyz' as AccountId,
      title: 'Coin deposit',
      amount: 125000 as MinorUnits,
      currency: XYZ,
      direction: 'inflow',
      occurredOn: '2026-01-10' as CivilDate,
    }),
  ]),
];

describe('Settings navigation and FormattingProvider wiring', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('TopBar Settings gear navigates to /settings stub page', async () => {
    const user = userEvent.setup();
    renderApp({ path: '/overview', seed: ONBOARDED });

    const settingsLink = await screen.findByRole('link', { name: 'Settings' });
    expect(settingsLink).toHaveAttribute('href', '/settings');
    await user.click(settingsLink);

    expect(await screen.findByRole('heading', { name: 'Settings' })).toBeInTheDocument();
  });

  it('/settings/formatting resolves to the FormattingPage stub', async () => {
    renderApp({ path: '/settings/formatting', seed: ONBOARDED });
    expect(
      await screen.findByRole('heading', { name: 'Formatting & Regional' }),
    ).toBeInTheDocument();
  });

  it('/settings/data-backup resolves to DataBackupPage', async () => {
    renderApp({ path: '/settings/data-backup', seed: ONBOARDED });
    expect(await screen.findByRole('heading', { name: 'Data & Backup' })).toBeInTheDocument();
  });

  it('FormattingProvider feeds DB formatting settings and custom currencies into Entries and AmountInput', async () => {
    const user = userEvent.setup();
    renderApp({ path: '/entries', seed: CUSTOM_FORMATTING_SEED });

    expect((await screen.findAllByText('+1.250,00 X XYZ')).length).toBeGreaterThanOrEqual(1);

    await user.click(screen.getByRole('link', { name: 'New Entry' }));
    expect(await screen.findByText('Use , for decimals')).toBeInTheDocument();
  });

  it('requests navigator.storage.persist() silently once on startup', async () => {
    const persist = vi.fn(() => Promise.resolve(true));
    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: { persist },
    });

    renderApp({ path: '/overview', seed: ONBOARDED });
    await screen.findByRole('heading', { name: 'Your Money Overview' });

    expect(persist).toHaveBeenCalledTimes(1);
  });

  it('AccountEditor allows picking a Custom Currency from FormattingProvider', async () => {
    const user = userEvent.setup();
    renderApp({ path: '/accounts/new', seed: CUSTOM_FORMATTING_SEED });

    const search = await screen.findByRole('searchbox', { name: 'Search currencies' });
    await user.type(search, 'XYZ');
    const option = screen.getByRole('radio', { name: /XYZ/ });
    await user.click(option);

    expect(screen.getByText('Use , for decimals')).toBeInTheDocument();
  });

  it('EntryEditor opens an existing Entry in a Custom Currency', async () => {
    renderApp({ path: '/entries/entry-xyz', seed: CUSTOM_FORMATTING_SEED });

    const titleInput = await screen.findByLabelText('Title (optional)');
    expect(titleInput).toHaveValue('Coin deposit');
  });

  it('Settings hub renders all 6 cards with exact copy and workspace links', async () => {
    renderApp({ path: '/settings', seed: ONBOARDED });

    expect(await screen.findByText('Workspace Preferences')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Settings' })).toBeInTheDocument();
    expect(
      screen.getByText('Formatting, entries, backup, and workspace tools.'),
    ).toBeInTheDocument();

    expect(screen.getByRole('heading', { name: 'Formatting & Regional' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Formatting & Regional/i })).toHaveAttribute(
      'href',
      '/settings/formatting',
    );

    expect(screen.getByRole('heading', { name: 'Entries' })).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: /Auto-add titles/i })).toBeInTheDocument();

    expect(screen.getByRole('heading', { name: 'Data & Backup' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Data & Backup/i })).toHaveAttribute(
      'href',
      '/settings/data-backup',
    );

    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(headings.slice(0, 4)).toEqual([
      'Formatting & Regional',
      'Tax',
      'Entries',
      'Data & Backup',
    ]);
    expect(screen.getByText('Saved on this device only')).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Show total spent on Budgets' })).toHaveAttribute(
      'aria-checked',
      'false',
    );

    expect(screen.getByRole('heading', { name: 'Workspace Tools' })).toBeInTheDocument();
    expect(screen.getByText('Utilities')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Manage Categories/i })).toHaveAttribute(
      'href',
      '/settings/categories',
    );
    expect(screen.getByRole('link', { name: /Books/i })).toHaveAttribute('href', '/settings/books');
    expect(screen.getByRole('link', { name: /Saved Titles/i })).toHaveAttribute(
      'href',
      '/settings/saved-titles',
    );
    expect(screen.getByRole('link', { name: /Recently Deleted/i })).toHaveAttribute(
      'href',
      '/settings/recently-deleted',
    );

    expect(screen.getByRole('heading', { name: 'Danger Zone' })).toBeInTheDocument();
    expect(screen.getByText('Remove your data from this device only')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Clear This Device' })).toBeInTheDocument();
  });

  it('Auto-add titles switch persists via accessible toggle', async () => {
    const user = userEvent.setup();
    let opened: Awaited<ReturnType<ReturnType<typeof memoryStart>>> | undefined;
    const base = memoryStart(ONBOARDED);
    const shared = async () => (opened ??= await base());

    const first = renderApp({ path: '/settings', start: shared });

    const toggle = await screen.findByRole('switch', { name: /Auto-add titles/i });
    expect(toggle).toHaveAttribute('aria-checked', 'true');

    await user.click(toggle);
    expect(await screen.findByText('Saved')).toBeInTheDocument();
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    first.unmount();

    renderApp({ path: '/settings', start: shared });
    const reloadedToggle = await screen.findByRole('switch', { name: /Auto-add titles/i });
    await vi.waitFor(() => {
      expect(reloadedToggle).toHaveAttribute('aria-checked', 'false');
    });
  });

  it('Persistence badge reflects Protected and Not protected storage state', async () => {
    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: {
        persisted: vi.fn(() => Promise.resolve(true)),
        persist: vi.fn(() => Promise.resolve(true)),
      },
    });
    const first = renderApp({ path: '/settings', seed: ONBOARDED });
    expect(await screen.findByText('Protected')).toBeInTheDocument();
    first.unmount();

    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: {
        persisted: vi.fn(() => Promise.resolve(false)),
        persist: vi.fn(() => Promise.resolve(false)),
      },
    });
    renderApp({ path: '/settings', seed: ONBOARDED });
    expect(await screen.findByText('Not protected')).toBeInTheDocument();
  });

  it('Clear This Device requires typed CLEAR, wipes device data, and resets Book scope', async () => {
    const user = userEvent.setup();
    const { useBookScopeStore } = await import('../state/book-scope-store');
    useBookScopeStore.getState().setScope({ kind: 'one', bookId: 'home' as BookId });

    let opened: Awaited<ReturnType<ReturnType<typeof memoryStart>>> | undefined;
    const base = memoryStart(CUSTOM_FORMATTING_SEED);
    const shared = async () => (opened ??= await base());

    const first = renderApp({ path: '/settings', start: shared });

    await user.click(await screen.findByRole('button', { name: 'Clear This Device' }));
    expect(await screen.findByRole('heading', { name: 'Clear this device?' })).toBeInTheDocument();
    expect(
      screen.getByText(
        'This removes all local data from this browser. Download a Backup first if you want a copy. Type CLEAR to confirm.',
      ),
    ).toBeInTheDocument();

    const confirmButton = screen.getByRole('button', { name: 'Clear This Device' });
    expect(confirmButton).toBeDisabled();

    const input = screen.getByLabelText('Type CLEAR to confirm');
    await user.type(input, 'clear');
    expect(confirmButton).toBeDisabled();

    await user.clear(input);
    await user.type(input, 'CLEAR');
    expect(confirmButton).toBeEnabled();

    await user.click(confirmButton);
    await vi.waitFor(() => {
      expect(screen.queryByRole('heading', { name: 'Clear this device?' })).not.toBeInTheDocument();
    });
    expect(useBookScopeStore.getState().scope).toEqual({ kind: 'all' });
    // FirstRunGate must immediately transition to onboarding without a reload.
    expect(
      await screen.findByRole('heading', { name: /Welcome to Exospine/i }),
    ).toBeInTheDocument();
    first.unmount();
  });
});
