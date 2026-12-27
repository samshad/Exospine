import { TooltipProvider } from '@/components/ui/tooltip';
import type { CivilDate } from '@/domain';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { MonthStepper } from '../MonthStepper';
import { stepLabel } from '../period/period-texts';

const MARCH = '2026-03-01' as CivilDate;

function setup() {
  const handlers = { onPrevious: vi.fn(), onNext: vi.fn(), onPickMonth: vi.fn() };
  render(
    <TooltipProvider>
      <MonthStepper month={MARCH} {...handlers} />
    </TooltipProvider>,
  );
  return handlers;
}

describe('MonthStepper', () => {
  it('shows the month label as a button', () => {
    setup();
    expect(screen.getByRole('button', { name: 'March 2026' })).toBeInTheDocument();
  });

  it('names the arrows from stepLabel and calls back', async () => {
    const handlers = setup();
    await userEvent.click(screen.getByRole('button', { name: stepLabel(-1, 'month') }));
    await userEvent.click(screen.getByRole('button', { name: stepLabel(1, 'month') }));
    expect(handlers.onPrevious).toHaveBeenCalledTimes(1);
    expect(handlers.onNext).toHaveBeenCalledTimes(1);
  });

  it('swaps the label for a month input and reports the picked month', async () => {
    const handlers = setup();
    await userEvent.click(screen.getByRole('button', { name: 'March 2026' }));
    const input = screen.getByLabelText('March 2026');
    expect(input).toHaveValue('2026-03');
    fireEvent.change(input, { target: { value: '2026-07' } });
    expect(handlers.onPickMonth).toHaveBeenCalledWith('2026-07-01');
    expect(screen.getByRole('button', { name: 'March 2026' })).toBeInTheDocument();
  });
});
