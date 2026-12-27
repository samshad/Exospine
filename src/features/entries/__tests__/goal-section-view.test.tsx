/** A pick in the Goal picker keeps what the slice knows of the saved row (#700). */
import { testGoal } from '@/db/testing/goal-fixture';
import type { CurrencyCode, GoalId } from '@/domain';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';

import { GoalSection } from '../components/sections/GoalSection';

it('keeps the stored link when another Goal is picked', async () => {
  const user = userEvent.setup();
  const onChange = vi.fn();
  const stored = { goalId: 'goal-1', currency: 'CAD' as CurrencyCode };
  render(
    <GoalSection
      slice={{ goalId: 'goal-1', takesOut: true, stored, removed: true }}
      goals={[testGoal(), testGoal({ id: 'goal-2' as GoalId, name: 'Car' })]}
      disabled={false}
      transfer={false}
      onChange={onChange}
    />,
  );
  await user.click(screen.getByRole('combobox', { name: 'Goal' }));
  await user.click(await screen.findByRole('option', { name: 'Car' }));
  expect(onChange).toHaveBeenCalledWith({
    goalId: 'goal-2',
    takesOut: true,
    stored,
    removed: false,
  });
});
