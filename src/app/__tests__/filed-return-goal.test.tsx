import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import type { CivilDate, GoalId } from '@/domain';

import { openFiled } from './helpers/filed-app';
import { startClock } from './helpers/schedule-app';
import { taxSeed } from './helpers/tax-entry-seed';
import { taxFiling } from './helpers/tax-filing-seed';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
beforeEach(startClock); // today is 2026-12-12
afterEach(() => {
  vi.useRealTimers();
});

const TITLE = 'Change a filed return?';
const december = () =>
  taxFiling('dec', {
    periodStart: '2026-12-01' as CivilDate,
    periodEnd: '2027-01-31' as CivilDate,
  });

/** The Recurring contribution dialog of a Goal, filled as an Income into the Shop's Account. */
async function openContribution(filing = december()) {
  const app = openFiled(
    '/plan/goals/g1',
    taxSeed(filing, goalStatement(testGoal({ id: 'g1' as GoalId, name: 'Camera' }))),
  );
  await app.user.click(await screen.findByRole('button', { name: 'Recurring contribution' }));
  const dialog = await screen.findByRole('dialog', { name: 'Recurring contribution' });
  await app.user.click(within(dialog).getByRole('radio', { name: 'Income' }));
  await app.user.click(within(dialog).getByRole('combobox', { name: 'Account' }));
  await app.user.click(await screen.findByRole('option', { name: /Business Chequing/ }));
  await app.user.click(within(dialog).getByRole('button', { name: 'Salary' }));
  const amount = within(dialog).getByLabelText('Amount per contribution');
  await app.user.type(amount, '100');
  const save = within(dialog).getByRole('button', { name: /^Save$/ });
  const saved = () =>
    app.rows<{ status: string }>("SELECT status FROM entries WHERE goal_id = 'g1' ORDER BY status");
  return { ...app, dialog, amount, save, saved };
}

describe('a recurring Goal contribution first paid into a filed period (story 166)', () => {
  it('asks; "Go back" keeps the dialog as it was and writes nothing', async () => {
    const { user, amount, save, saved } = await openContribution();
    await user.click(save);
    const asked = await screen.findByRole('dialog', { name: TITLE });
    expect(asked).toHaveTextContent('Saving changes that return.');
    await user.click(within(asked).getByRole('button', { name: 'Go back' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: TITLE })).toBeNull();
    });
    await vi.advanceTimersByTimeAsync(1_000);
    expect(screen.getByRole('dialog', { name: 'Recurring contribution' })).toBeInTheDocument();
    expect(amount).toHaveValue('100');
    expect(screen.queryByText(/contribution saved|Couldn't|try again/i)).toBeNull();
    expect(await saved()).toEqual([]);

    await user.click(save);
    await user.click(await screen.findByRole('button', { name: 'Save anyway' }));
    await waitFor(async () => {
      expect(await saved()).toEqual([{ status: 'posted' }, { status: 'scheduled' }]);
    });
  });

  it('asks nothing when the first payment is in no filed period', async () => {
    const { user, save, saved } = await openContribution(taxFiling('q3'));
    await user.click(save);
    await waitFor(async () => {
      expect(await saved()).toHaveLength(2);
    });
    expect(screen.queryByRole('dialog', { name: TITLE })).toBeNull();
  });
});
