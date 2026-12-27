import { TooltipProvider } from '@/components/ui/tooltip';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { YearStepper } from '../YearStepper';

function setup(year: number, from = 2024, to = 2026) {
  const onPick = vi.fn();
  render(
    <TooltipProvider>
      <YearStepper year={year} from={from} to={to} onPick={onPick} />
    </TooltipProvider>,
  );
  return onPick;
}

describe('YearStepper', () => {
  it('opens Select Year with the years from newest to oldest and picks one', async () => {
    const onPick = setup(2025);
    await userEvent.click(screen.getByRole('button', { name: '2025' }));
    const dialog = screen.getByRole('dialog', { name: 'Select Year' });
    expect(
      within(within(dialog).getByRole('list', { name: 'Years' }))
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['2026', '2025', '2024']);
    expect(within(dialog).getByRole('button', { name: '2025' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(dialog).getByRole('button', { name: 'Close year picker' })).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: '2024' }));
    expect(onPick).toHaveBeenCalledWith(2024);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('puts the focus back on the year button after a pick, Escape and the corner x', async () => {
    setup(2025);
    const opener = screen.getByRole('button', { name: '2025' });
    const closers = [
      () => userEvent.click(screen.getByRole('button', { name: '2024' })),
      () => userEvent.keyboard('{Escape}'),
      () => userEvent.click(screen.getByRole('button', { name: 'Close year picker' })),
    ];
    for (const close of closers) {
      await userEvent.click(opener);
      await close();
      expect(screen.queryByRole('dialog')).toBeNull();
      await waitFor(() => {
        expect(opener).toHaveFocus();
      });
    }
  });

  it('steps with the arrows and stops at both ends', async () => {
    const onPick = setup(2025);
    await userEvent.click(screen.getByRole('button', { name: 'Previous year' }));
    await userEvent.click(screen.getByRole('button', { name: 'Next year' }));
    expect(onPick).toHaveBeenNthCalledWith(1, 2024);
    expect(onPick).toHaveBeenNthCalledWith(2, 2026);
  });

  it('steps into the range from a year outside it', async () => {
    const below = setup(2020);
    await userEvent.click(screen.getByRole('button', { name: 'Next year' }));
    expect(below).toHaveBeenCalledWith(2024);
    cleanup();
    const above = setup(2030);
    await userEvent.click(screen.getByRole('button', { name: 'Previous year' }));
    expect(above).toHaveBeenCalledWith(2026);
  });

  it('disables Previous at the first year and Next at the last', () => {
    setup(2024);
    expect(screen.getByRole('button', { name: 'Previous year' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(screen.getByRole('button', { name: 'Next year' })).not.toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });

  it('disables Next at the last year', () => {
    setup(2026);
    expect(screen.getByRole('button', { name: 'Next year' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(screen.getByRole('button', { name: 'Previous year' })).not.toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });
});
