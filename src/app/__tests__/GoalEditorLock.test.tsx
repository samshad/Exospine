import { accountStatement, entrySeed, testAccount, testEntry } from '@/db/testing';
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import type { AccountId, CivilDate, CurrencyCode, EntryId, Goal, MinorUnits } from '@/domain';
import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { controlledStart, type StartControl } from './helpers/controlled-start';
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

const EUR = accountStatement(
  testAccount({ id: 'acc-eur' as AccountId, name: 'Euro', currency: 'EUR' as CurrencyCode }),
);
const goalSeed = (over: Partial<Goal> = {}) => goalStatement(testGoal(over));
const linked = (over: Parameters<typeof testEntry>[0] = {}) =>
  testEntry({
    id: 'e1' as EntryId,
    goalId: 'goal-1',
    direction: 'inflow',
    categoryId: null,
    occurredOn: '2026-12-05' as CivilDate,
    amount: 5000 as MinorUnits,
    ...over,
  });
const LOCKED = 'Currency is locked because this goal has contributions.';

function setup(seed: Parameters<typeof controlledStart>[0], control: Partial<StartControl> = {}) {
  const c = controlledStart([...ONBOARDED, EUR, goalSeed(), ...seed]);
  Object.assign(c.control, control);
  renderApp({ path: '/plan/goals/goal-1/edit', from: '/plan/goals', start: c.start });
  return c;
}
const pills = () => screen.findByRole('radiogroup', { name: 'Currency' });

describe('Goal currency lock (story 18)', () => {
  it('locks when the only linked Entry is a waiting recurring contribution', async () => {
    setup(
      entrySeed([
        linked({
          status: 'scheduled',
          scheduleKind: 'repeating',
          repeatEvery: 1,
          repeatUnit: 'monthly',
        }),
      ]),
    );
    const group = await pills();
    expect(await screen.findByText(LOCKED)).toBeVisible();
    for (const radio of within(group).getAllByRole('radio')) expect(radio).toBeDisabled();
  });

  it('locks when the only linked Entry is a Withdrawal', async () => {
    setup(entrySeed([linked({ direction: 'outflow' })]));
    const group = await pills();
    expect(await screen.findByText(LOCKED)).toBeVisible();
    for (const radio of within(group).getAllByRole('radio')) expect(radio).toBeDisabled();
  });

  it('unlocks when the only link was removed', async () => {
    setup(entrySeed([linked({ goalId: null })]));
    const group = await pills();
    expect(within(group).getByRole('radio', { name: 'EUR' })).toBeEnabled();
    expect(screen.queryByText(LOCKED)).toBeNull();
  });

  it('keeps the form closed while the Saved read is pending, then opens it', async () => {
    let release = (): void => undefined;
    const until = new Promise<unknown>((resolve) => {
      release = () => {
        resolve(undefined);
      };
    });
    setup([], { holdReads: { match: /total_too_large/, until } });
    await screen.findByRole('dialog', { name: 'Edit goal' });
    expect(screen.queryByRole('radiogroup', { name: 'Currency' })).toBeNull();
    await act(async () => {
      release();
      await until;
    });
    expect(await pills()).toBeVisible();
  });

  it('never opens the currency when the Saved read fails', async () => {
    setup([], { failReads: /total_too_large/ });
    await screen.findByRole('dialog', { name: 'Edit goal' });
    await waitFor(() => {
      expect(screen.queryByRole('radiogroup', { name: 'Currency' })).toBeNull();
    });
    expect(screen.queryByRole('radio', { name: 'EUR' })).toBeNull();
  });
});
