import type { Statement } from '@/db';
import { accountStatement, entrySeed, testAccount, testEntry } from '@/db/testing';
import type { AccountId, CivilDate, EntryId, MinorUnits } from '@/domain';
import { moneyText } from '@/test/money-text';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const SEED: readonly Statement[] = [
  ...ONBOARDED,
  accountStatement(testAccount({ id: 'chq' as AccountId, name: 'Chequing' })),
  ...entrySeed(
    [
      ['in-range', 3000, '2026-03-10'],
      ['before', 500, '2026-02-20'],
      ['after', 700, '2026-05-01'],
    ].map(([id, amount, date]) =>
      testEntry({
        id: id as EntryId,
        accountId: 'chq' as AccountId,
        amount: amount as MinorUnits,
        occurredOn: date as CivilDate,
        direction: 'outflow',
      }),
    ),
  ),
];

beforeEach(() => {
  vi.setSystemTime(new Date('2026-12-27T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const RANGE = 'Mar 1, 2026 – Apr 15, 2026';

async function applyRange(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('tab', { name: 'Custom' }));
  const dialog = await screen.findByRole('dialog', { name: 'Date range' });
  for (const [label, value] of [
    ['From', '2026-03-01'],
    ['To', '2026-04-15'],
  ] as const) {
    await user.clear(within(dialog).getByLabelText(label));
    await user.type(within(dialog).getByLabelText(label), value);
  }
  await user.click(within(dialog).getByRole('button', { name: 'Apply' }));
}

describe('Account details on a Custom range', () => {
  it('applies a range from the dialog; label, address and totals follow, and the label reopens it', async () => {
    const { router } = renderApp({ path: '/accounts/chq?period=all', seed: SEED });
    const user = userEvent.setup();
    await screen.findByText('All time', { selector: 'span' });
    await user.click(screen.getByRole('tab', { name: 'Custom' }));
    const first = await screen.findByRole('dialog', { name: 'Date range' });
    expect(within(first).getByLabelText('From')).toHaveValue('2026-12-27');
    expect(within(first).getByLabelText('To')).toHaveValue('2026-12-27');
    expect(within(first).queryByRole('button', { name: 'Clear' })).toBeNull();
    await user.keyboard('{Escape}');

    await applyRange(user);
    expect(await screen.findByRole('button', { name: RANGE })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(router.state.location.search).toBe('?period=2026-03-01_2026-04-15');
    expect(screen.queryByRole('button', { name: /^Previous|^Next/ })).toBeNull();
    const expense = screen.getByText('Expense', { selector: 'dt' }).parentElement;
    if (expense === null) throw new Error('missing');
    await waitFor(() => {
      expect(within(expense).getByText(moneyText('−$30.00 CAD'))).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: RANGE }));
    expect(await screen.findByRole('dialog', { name: 'Date range' })).toBeInTheDocument();
  });

  it('keeps Apply off until both dates are set and in order', async () => {
    renderApp({ path: '/accounts/chq', seed: SEED });
    const user = userEvent.setup();
    await screen.findByText('Dec 2026');
    await user.click(screen.getByRole('tab', { name: 'Custom' }));
    const dialog = await screen.findByRole('dialog', { name: 'Date range' });
    const apply = within(dialog).getByRole('button', { name: 'Apply' });
    expect(apply).toBeEnabled();
    await user.clear(within(dialog).getByLabelText('To'));
    expect(apply).toBeDisabled();
    await user.type(within(dialog).getByLabelText('To'), '2026-11-01');
    expect(apply).toBeDisabled();
  });

  it('keeps the previous period when the corner x closes the dialog', async () => {
    const { router } = renderApp({ path: '/accounts/chq', seed: SEED });
    const user = userEvent.setup();
    await screen.findByText('Dec 2026');
    await user.click(screen.getByRole('tab', { name: 'Custom' }));
    const dialog = await screen.findByRole('dialog', { name: 'Date range' });
    await user.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('Dec 2026')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Month' })).toHaveAttribute('aria-selected', 'true');
    expect(router.state.location.search).toBe('');
  });

  it('opens the range named in the address on reload', async () => {
    renderApp({ path: '/accounts/chq?period=2026-03-01_2026-04-15', seed: SEED });
    expect(await screen.findByRole('button', { name: RANGE })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Custom' })).toHaveAttribute('aria-selected', 'true');
  });
});
