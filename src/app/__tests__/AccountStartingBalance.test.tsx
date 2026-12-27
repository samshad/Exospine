import { moneyMatch } from '@/test/money-text';
import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';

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

async function openAdd(name: string) {
  renderApp({ path: '/accounts', seed: ONBOARDED });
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
