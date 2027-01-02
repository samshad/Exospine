import type { Statement } from '@/db';
import { accountStatement, testAccount } from '@/db/testing';
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import type { AccountId, GoalId } from '@/domain';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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
});

const TEXT = 'Pick two different open accounts in CAD to save a Transfer, or switch to Income.';
const CLOSED = accountStatement(
  testAccount({ id: 'old' as AccountId, name: 'Old', isClosed: true, sortOrder: 6 }),
);

async function openDialog(extra: readonly Statement[]) {
  renderApp({
    path: '/plan/goals/g1',
    from: '/plan/goals',
    seed: [...ONBOARDED, goalStatement(testGoal({ id: 'g1' as GoalId, name: 'Trip' })), ...extra],
  });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  await user.click(await screen.findByRole('button', { name: 'Recurring contribution' }));
  const dialog = await screen.findByRole('dialog', { name: 'Recurring contribution' });
  await within(dialog).findByLabelText('Amount per contribution');
  return { user, dialog };
}
const save = (d: HTMLElement) => within(d).getByRole('button', { name: /^Save$/ });

describe('Recurring contribution with one open Account (text 11)', () => {
  it('fills From, leaves To empty, explains it and keeps Save off in a Transfer', async () => {
    const { user, dialog } = await openDialog([]);
    expect(within(dialog).getByRole('combobox', { name: 'From' })).toHaveTextContent('Cash');
    expect(within(dialog).getByRole('combobox', { name: 'To' })).toHaveTextContent(
      'Choose an account',
    );
    expect(within(dialog).getByText(TEXT)).toBeVisible();
    await user.type(within(dialog).getByLabelText('Amount per contribution'), '100');
    expect(save(dialog)).toBeDisabled();
  });

  it('still saves an Income contribution', async () => {
    const { user, dialog } = await openDialog([]);
    await user.click(within(dialog).getByRole('radio', { name: 'Income' }));
    expect(within(dialog).queryByText(TEXT)).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: 'Salary' }));
    await user.type(within(dialog).getByLabelText('Amount per contribution'), '100');
    expect(save(dialog)).toBeEnabled();
  });

  it('says why 12,50 is refused once the amount is left', async () => {
    const { user, dialog } = await openDialog([]);
    const amount = within(dialog).getByLabelText('Amount per contribution');
    await user.type(amount, '12,50');
    expect(amount).toBeValid();
    await user.tab();
    expect(amount).toHaveAccessibleDescription(/Enter a number, or a sum like 12\.50\+3\.20/);
    expect(save(dialog)).toBeDisabled();
  });

  it('does not count a closed Account as a second one', async () => {
    const { dialog } = await openDialog([CLOSED]);
    expect(within(dialog).getByText(TEXT)).toBeVisible();
    expect(save(dialog)).toBeDisabled();
  });
});
