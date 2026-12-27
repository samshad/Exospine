import { TooltipProvider } from '@/components/ui/tooltip';
import type { CivilDate, PeriodKind } from '@/domain';
import { pressEveryWay } from '@/test/press-every-way';
import { act, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import { PeriodPicker } from '../period/PeriodPicker';
import { CYCLE_SAVE_FAILED_TEXT } from '../period/period-texts';
import { type PeriodPickerState, usePeriodPicker } from '../period/use-period-picker';

const { toast } = vi.hoisted(() => ({
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
}));
vi.mock('sonner', () => ({ toast }));

const DAY = '2026-12-27' as CivilDate;

function picker(kind: PeriodKind, over: Partial<PeriodPickerState> = {}): PeriodPickerState {
  return {
    period: { kind: 'all-time', from: null, to: null },
    kind,
    label: 'Label',
    canGoNext: true,
    cycleDay: 25,
    onKind: vi.fn(),
    onShift: vi.fn(),
    cycleOpen: false,
    onCycleOpen: vi.fn(),
    onCycleDay: vi.fn(),
    rangeOpen: false,
    rangeFrom: DAY,
    rangeTo: DAY,
    onRangeOpen: vi.fn(),
    onRange: vi.fn(),
    ...over,
  };
}

function Bar({ p }: { p: PeriodPickerState }) {
  return (
    <TooltipProvider>
      <PeriodPicker picker={p} />
    </TooltipProvider>
  );
}

const ARROWS = /^(Previous|Next) /;

describe('PeriodPicker', () => {
  it('has the five tabs, the shown kind selected', () => {
    render(<Bar p={picker('cycle')} />);
    const tabs = screen.getAllByRole('tab').map((tab) => tab.textContent);
    expect(tabs).toEqual(['Month', 'Year', 'All time', 'Cycle', 'Custom']);
    expect(screen.getByRole('tab', { name: 'Cycle' })).toHaveAttribute('aria-selected', 'true');
  });

  it.each([
    ['month', 'month'],
    ['year', 'year'],
    ['cycle', 'cycle'],
  ] as const)('names the arrows by unit on %s', (kind, unit) => {
    render(<Bar p={picker(kind)} />);
    expect(screen.getByRole('button', { name: `Previous ${unit}` })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: `Next ${unit}` })).toBeInTheDocument();
  });

  it('disables Next when there is nothing later', async () => {
    const p = picker('cycle', { canGoNext: false });
    render(<Bar p={p} />);
    expect(screen.getByRole('button', { name: 'Next cycle' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await pressEveryWay(userEvent.setup(), screen.getByRole('button', { name: 'Next cycle' }));
    expect(p.onShift).not.toHaveBeenCalled();
  });

  it.each(['all-time', 'custom'] as const)('has no arrows on %s', (kind) => {
    render(<Bar p={picker(kind)} />);
    expect(screen.queryByRole('button', { name: ARROWS })).toBeNull();
  });

  it('shows Cycle settings only on Cycle, and opens the Cycle dialog from it', async () => {
    const onCycleOpen = vi.fn();
    const { rerender } = render(<Bar p={picker('month')} />);
    expect(screen.queryByRole('button', { name: 'Cycle settings' })).toBeNull();
    rerender(<Bar p={picker('cycle', { onCycleOpen })} />);
    await userEvent.click(screen.getByRole('button', { name: 'Cycle settings' }));
    expect(onCycleOpen).toHaveBeenCalledWith(true);
  });

  it('lists Day 1 to Day 31 with the saved day pressed and focused, and a tap picks it', async () => {
    const onCycleDay = vi.fn();
    render(<Bar p={picker('cycle', { cycleOpen: true, onCycleDay })} />);
    const dialog = await screen.findByRole('dialog', { name: 'Cycle' });
    const list = within(dialog).getByRole('list', { name: 'Cycle start day' });
    const rows = within(list).getAllByRole('button');
    expect(rows.map((row) => row.textContent)).toEqual(
      Array.from({ length: 31 }, (_, index) => `Day ${String(index + 1)}`),
    );
    expect(rows.filter((row) => row.getAttribute('aria-pressed') === 'true')).toEqual([rows[24]]);
    expect(rows[24]).toHaveFocus();
    await userEvent.click(within(list).getByRole('button', { name: 'Day 3' }));
    expect(onCycleDay).toHaveBeenCalledWith(3);
  });

  it('makes the label on Custom a button that reopens the range dialog', async () => {
    const onRangeOpen = vi.fn();
    render(<Bar p={picker('custom', { label: 'A – B', onRangeOpen })} />);
    await userEvent.click(screen.getByRole('button', { name: 'A – B' }));
    expect(onRangeOpen).toHaveBeenCalledWith(true);
  });

  it('keeps Apply off until both dates are set, and shows no Clear', async () => {
    const onRange = vi.fn();
    render(
      <Bar p={picker('custom', { rangeOpen: true, onRange, rangeFrom: DAY, rangeTo: DAY })} />,
    );
    const dialog = await screen.findByRole('dialog', { name: 'Date range' });
    expect(within(dialog).queryByRole('button', { name: 'Clear' })).toBeNull();
    const apply = within(dialog).getByRole('button', { name: 'Apply' });
    expect(apply).toBeEnabled();
    await userEvent.clear(within(dialog).getByLabelText('From'));
    expect(apply).toBeDisabled();
    await userEvent.type(within(dialog).getByLabelText('From'), '2026-12-01');
    expect(apply).toBeEnabled();
    await userEvent.click(apply);
    expect(onRange).toHaveBeenCalledWith('2026-12-01', DAY);
  });

  it('picks a tab through onKind', async () => {
    const onKind = vi.fn();
    render(<Bar p={picker('month', { onKind })} />);
    await userEvent.click(screen.getByRole('tab', { name: 'Custom' }));
    expect(onKind).toHaveBeenCalledWith('custom');
  });
});

describe('usePeriodPicker Cycle start day', () => {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <MemoryRouter>{children}</MemoryRouter>
  );

  it('toasts the save failure once from the picker, and drops the pending day', async () => {
    toast.error.mockClear();
    const { result } = renderHook(
      () =>
        usePeriodPicker({
          cycleStartDay: 25,
          onCycleStartDay: () => Promise.reject(new Error('refused')),
        }),
      { wrapper },
    );
    act(() => {
      result.current.onCycleDay(5);
    });
    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledTimes(1);
    });
    expect(toast.error).toHaveBeenCalledWith(CYCLE_SAVE_FAILED_TEXT);
    expect(CYCLE_SAVE_FAILED_TEXT).toBe('Could not save your cycle start day.');
    await waitFor(() => {
      expect(result.current.cycleDay).toBe(25);
    });
  });
});
