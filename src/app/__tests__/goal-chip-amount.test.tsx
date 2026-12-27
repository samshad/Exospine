import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import type { GoalId } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';

beforeEach(() => {
  window.sessionStorage.clear();
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const SEED = [...ONBOARDED, goalStatement(testGoal({ id: 'g-trip' as GoalId, name: 'Holiday' }))];

async function press(label: string) {
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const { router } = renderApp({ path: '/plan', seed: SEED });
  const chip = await screen.findByRole('button', { name: label });
  await waitFor(() => {
    expect(chip).toBeEnabled();
  });
  await user.click(chip);
  const dialog = await screen.findByRole('dialog', { name: 'New entry' });
  return { router, amount: await within(dialog).findByLabelText('Amount') };
}

const stateOf = (state: unknown) => state as Record<string, unknown>;

describe('A Goal chip amount stays out of the address', () => {
  it.each([
    { label: '+10', amountMinor: 1000, shown: '10.00' },
    { label: '+50', amountMinor: 5000, shown: '50.00' },
    { label: '+100', amountMinor: 10000, shown: '100.00' },
  ])(
    '$label opens the editor with $shown and keeps it out of the address and history state',
    async ({ label, amountMinor, shown }) => {
      const { router, amount } = await press(label);
      expect(amount).toHaveValue(shown);
      expect(new URLSearchParams(router.state.location.search).has('amount')).toBe(false);
      // The whole state, not a search for digits: a random key could hold them by chance.
      const { amountKey, ...rest } = stateOf(router.state.location.state);
      expect(rest).toEqual({ background: '/plan', backgroundKey: 'default' });
      expect(amountKey).toEqual(expect.any(String));
      expect(amountKey).not.toBe(String(amountMinor));
    },
  );

  it('Custom opens an empty Amount, with no amount key in the history state', async () => {
    const { router, amount } = await press('Custom');
    expect(amount).toHaveValue('');
    expect(stateOf(router.state.location.state)).not.toHaveProperty('amountKey');
  });
});
