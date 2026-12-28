import type { StartupResult } from '@/db';
import { moneyMatch } from '@/test/money-text';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

async function openAdd(name: string, start?: () => Promise<StartupResult>) {
  renderApp({ path: '/accounts', ...(start ? { start } : { seed: ONBOARDED }) });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  await user.click(await screen.findByRole('link', { name: 'Add Account' }));
  const dialog = await screen.findByRole('dialog', { name: 'Add account' });
  await user.type(within(dialog).getByLabelText('Name'), name);
  return { user, dialog };
}

async function chooseType(user: ReturnType<typeof userEvent.setup>, label: string) {
  await user.click(screen.getByRole('combobox', { name: 'Account type' }));
  await user.click(await screen.findByRole('option', { name: label }));
}

describe('Starting balance', () => {
  it('shows the three fields only when adding', async () => {
    const { dialog } = await openAdd('Chequing');
    expect(within(dialog).getByLabelText('Current balance (optional)')).toBeInTheDocument();
    expect(within(dialog).getByRole('switch', { name: 'Negative amount' })).not.toBeChecked();
    expect(within(dialog).getByText('As of')).toBeInTheDocument();
    expect(within(dialog).getByText('Dec 12, 2026')).toBeInTheDocument();
  });

  it('starts a Credit card as owed and shows it on the card', async () => {
    const { user, dialog } = await openAdd('Visa');
    await chooseType(user, 'Credit card');
    expect(within(dialog).getByRole('switch', { name: 'Negative amount' })).toBeChecked();
    await user.type(within(dialog).getByLabelText('Current balance (optional)'), '250');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('heading', { name: 'Visa' })).toBeInTheDocument();
    expect(await screen.findByText(moneyMatch('−$250.00 CAD'))).toBeInTheDocument();
    expect(screen.getByText('1 recorded entry')).toBeInTheDocument();
  });

  it('keeps a hand-set switch when the type changes', async () => {
    const { user, dialog } = await openAdd('Visa');
    const negative = within(dialog).getByRole('switch', { name: 'Negative amount' });
    await chooseType(user, 'Credit card');
    expect(negative).toBeChecked();
    await user.click(negative);
    expect(negative).not.toBeChecked();
    await chooseType(user, 'Savings');
    await chooseType(user, 'Credit card');
    expect(negative).not.toBeChecked();
  });

  it('refuses an as-of date in the future', async () => {
    const { user, dialog } = await openAdd('Cash box');
    await user.type(within(dialog).getByLabelText('Current balance (optional)'), '40');
    fireEvent.change(within(dialog).getByLabelText('Pick a date'), {
      target: { value: '2026-12-20' },
    });
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(
      within(dialog).getByText("A counted balance can't be in the future."),
    ).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Pick a date')).toHaveAccessibleDescription(
      "A counted balance can't be in the future.",
    );
    expect(screen.getByRole('dialog', { name: 'Add account' })).toBeInTheDocument();
  });

  it('records nothing for a zero balance', async () => {
    const { user, dialog } = await openAdd('Empty wallet');
    await user.type(within(dialog).getByLabelText('Current balance (optional)'), '0');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('heading', { name: 'Empty wallet' })).toBeInTheDocument();
    expect(screen.getAllByText('0 recorded entries').length).toBeGreaterThan(0);
  });

  it('shows the amount error under the balance field', async () => {
    const { user, dialog } = await openAdd('Chequing');
    await user.type(within(dialog).getByLabelText('Current balance (optional)'), '12+');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(
      within(dialog).getByText('Enter a number, or a sum like 12.50+3.20'),
    ).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Current balance (optional)')).toHaveFocus();
  });
});

/** `openAdd` over a database the test can read back. */
async function openStored(name: string) {
  const opened: Extract<StartupResult, { kind: 'ready' }>['database'][] = [];
  const base = memoryStart(ONBOARDED);
  const rendered = await openAdd(name, async () => {
    const result = await base();
    if (result.kind === 'ready') opened.push(result.database);
    return result;
  });
  const read = (sql: string) => {
    const database = opened[0];
    if (database === undefined) throw new Error('not open');
    return database.client.query(sql);
  };
  const entries = () =>
    read(
      `SELECT a.name, e.kind, e.status, e.direction, e.amount, e.occurred_on
         FROM entries e JOIN accounts a ON a.id = e.account_id`,
    );
  const accounts = () => read(`SELECT name FROM accounts WHERE name = '${name}'`);
  const balance = within(rendered.dialog).getByLabelText('Current balance (optional)');
  const save = () =>
    rendered.user.click(within(rendered.dialog).getByRole('button', { name: 'Save' }));
  return { ...rendered, balance, save, entries, accounts };
}

const starting = (name: string, day: string) => ({
  name,
  kind: 'balance-correction',
  status: 'posted',
  direction: 'inflow',
  amount: 4000,
  occurred_on: day,
});

describe('Starting balance as stored (#696)', () => {
  it.each([
    ['today', '2026-12-12'],
    ['yesterday', '2026-12-11'],
  ])('saves one starting Entry for a balance dated %s', async (_, day) => {
    const { user, dialog, balance, save, entries } = await openStored('Cash box');
    await user.type(balance, '40');
    fireEvent.change(within(dialog).getByLabelText('Pick a date'), { target: { value: day } });
    await save();
    await waitFor(async () => {
      expect(await entries()).toEqual([starting('Cash box', day)]);
    });
  });

  it('saves neither Account nor Entry for a balance dated tomorrow', async () => {
    const { user, dialog, balance, save, entries, accounts } = await openStored('Cash box');
    await user.type(balance, '40');
    fireEvent.change(within(dialog).getByLabelText('Pick a date'), {
      target: { value: '2026-12-13' },
    });
    await save();
    expect(within(dialog).getByLabelText('Pick a date')).toHaveAccessibleDescription(
      "A counted balance can't be in the future.",
    );
    expect(await entries()).toEqual([]);
    expect(await accounts()).toEqual([]);
  });

  it('saves with the first day when the form is left open over midnight', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-12-01T03:58:00Z')); // Nov 30, 23:58 in Halifax
    const { user, dialog, balance, save, entries } = await openStored('Night box');
    await user.type(balance, '40');
    expect(within(dialog).getByText('Nov 30, 2026')).toBeVisible();

    act(() => {
      vi.advanceTimersByTime(4 * 60 * 1000);
    });
    expect(new Date().toISOString() > '2026-12-01T04:00:00Z').toBe(true);
    expect(within(dialog).getByText('Nov 30, 2026')).toBeVisible();
    await save();
    await waitFor(async () => {
      expect(await entries()).toEqual([starting('Night box', '2026-11-30')]);
    });
    expect(await screen.findByRole('heading', { name: 'Night box' })).toBeInTheDocument();
  });
});
