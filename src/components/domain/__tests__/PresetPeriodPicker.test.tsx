import { TooltipProvider } from '@/components/ui/tooltip';
import { type CivilDate, customPeriod, type ReportPeriod } from '@/domain';
import { resetDeviceClock, setDeviceClock } from '@/test/mock-device-clock';
import { pressEveryWay } from '@/test/press-every-way';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PresetPeriodPicker } from '../period/PresetPeriodPicker';
import { CYCLE_SAVE_FAILED_TEXT } from '../period/period-texts';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const { toast } = vi.hoisted(() => ({
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
}));
vi.mock('sonner', () => ({ toast }));

const MENU = [
  'Today',
  'This week',
  'This month',
  'Last month',
  'This quarter',
  'Last quarter',
  'This year',
  'Last year',
  'Year to date',
  'This cycle',
  'All time',
  'Custom',
];
const HINT = 'moves with the calendar';
const ctx = { weekStart: 0, cycleStartDay: 25 };

function Host({
  initial,
  onCycleStartDay = () => Promise.resolve(),
  seen,
}: {
  initial: ReportPeriod;
  onCycleStartDay?: (day: number) => Promise<unknown>;
  seen?: (value: ReportPeriod) => void;
}) {
  const [value, setValue] = useState(initial);
  return (
    <TooltipProvider>
      <PresetPeriodPicker
        value={value}
        ctx={ctx}
        onCycleStartDay={onCycleStartDay}
        onChange={(next) => {
          seen?.(next);
          setValue(next);
        }}
      />
    </TooltipProvider>
  );
}

const rolling = (preset: Extract<ReportPeriod, { kind: 'rolling' }>['preset']): ReportPeriod => ({
  kind: 'rolling',
  preset,
});

async function pick(name: string) {
  await userEvent.click(screen.getByRole('button', { name: /^Period: / }));
  await userEvent.click(await screen.findByRole('menuitemradio', { name }));
}

beforeEach(() => {
  // 2026-12-20 noon in Halifax
  setDeviceClock({ now: Date.UTC(2026, 11, 20, 16) });
});

describe('PresetPeriodPicker', () => {
  it('opens a menu of the eleven presets and Custom, the trigger naming the period', async () => {
    render(<Host initial={rolling('this-month')} />);
    const trigger = screen.getByRole('button', { name: 'Period: This month' });
    await userEvent.click(trigger);
    const items = await screen.findAllByRole('menuitemradio');
    expect(items.map((item) => item.textContent)).toEqual(MENU);
    expect(screen.getByRole('menuitemradio', { name: 'This month' })).toBeChecked();
  });

  it('picking a preset again gives a rolling value', async () => {
    const seen = vi.fn();
    render(<Host initial={rolling('this-month')} seen={seen} />);
    await userEvent.click(screen.getByRole('button', { name: 'Previous period' }));
    expect(seen).toHaveBeenLastCalledWith({
      kind: 'fixed',
      period: expect.objectContaining({ kind: 'month' }) as unknown,
    });
    expect(screen.queryByText(HINT)).toBeNull();
    await pick('This month');
    expect(seen).toHaveBeenLastCalledWith({ kind: 'rolling', preset: 'this-month' });
    expect(screen.getByText(HINT)).toBeInTheDocument();
  });

  it('steps with Previous and Next, and Next stops at the current period', async () => {
    render(<Host initial={rolling('this-month')} />);
    const next = screen.getByRole('button', { name: 'Next period' });
    expect(next).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(screen.getByRole('button', { name: 'Previous period' }));
    expect(screen.getByRole('button', { name: 'Period: Nov 2026' })).toBeInTheDocument();
    expect(next).not.toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(next);
    expect(screen.getByRole('button', { name: 'Period: Dec 2026' })).toBeInTheDocument();
    expect(next).toHaveAttribute('aria-disabled', 'true');
    await pressEveryWay(userEvent.setup(), next);
    expect(screen.getByRole('button', { name: 'Period: Dec 2026' })).toBeInTheDocument();
  });

  it('names one day once when Today is stepped', async () => {
    render(<Host initial={rolling('today')} />);
    await userEvent.click(screen.getByRole('button', { name: 'Previous period' }));
    expect(screen.getByRole('button', { name: 'Period: Dec 19, 2026' })).toBeInTheDocument();
  });

  it('has no Next into a new year on a Year to date range left open past midnight', async () => {
    const period = customPeriod('2026-01-01' as CivilDate, '2026-12-19' as CivilDate);
    if (period === null) throw new Error('bad range');
    render(<Host initial={{ kind: 'fixed', period, ytd: true }} />);
    const next = screen.getByRole('button', { name: 'Next period' });
    expect(next).toHaveAttribute('aria-disabled', 'true');
    await pressEveryWay(userEvent.setup(), next);
    expect(screen.getByRole('button', { name: /^Period: / })).toHaveAccessibleName(
      'Period: Jan 1, 2026 – Dec 19, 2026',
    );
  });

  it('disables both arrows on All time', async () => {
    const seen = vi.fn();
    render(<Host initial={rolling('all-time')} seen={seen} />);
    expect(screen.getByRole('button', { name: 'Previous period' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(screen.getByRole('button', { name: 'Next period' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    for (const name of ['Previous period', 'Next period']) {
      await pressEveryWay(userEvent.setup(), screen.getByRole('button', { name }));
    }
    expect(seen).not.toHaveBeenCalled();
  });

  it('shows the hint only while the value rolls', async () => {
    render(<Host initial={rolling('this-quarter')} />);
    expect(screen.getByText(HINT)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Previous period' }));
    expect(screen.queryByText(HINT)).toBeNull();
  });

  it('opens the date-range dialog on Custom and accepts one day or many years', async () => {
    const seen = vi.fn();
    render(<Host initial={rolling('this-month')} seen={seen} />);
    await pick('Custom');
    const dialog = await screen.findByRole('dialog', { name: 'Date range' });
    expect(within(dialog).queryByRole('button', { name: 'Clear' })).toBeNull();
    await userEvent.clear(within(dialog).getByLabelText('From'));
    await userEvent.type(within(dialog).getByLabelText('From'), '2026-03-05');
    await userEvent.clear(within(dialog).getByLabelText('To'));
    await userEvent.type(within(dialog).getByLabelText('To'), '2026-03-05');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Apply' }));
    expect(seen).toHaveBeenLastCalledWith({
      kind: 'fixed',
      period: { kind: 'custom', from: '2026-03-05', to: '2026-03-05' },
    });
    await pick('Custom');
    const again = await screen.findByRole('dialog', { name: 'Date range' });
    await userEvent.clear(within(again).getByLabelText('From'));
    await userEvent.type(within(again).getByLabelText('From'), '2001-01-01');
    await userEvent.clear(within(again).getByLabelText('To'));
    await userEvent.type(within(again).getByLabelText('To'), '2026-12-20');
    await userEvent.click(within(again).getByRole('button', { name: 'Apply' }));
    expect(seen).toHaveBeenLastCalledWith({
      kind: 'fixed',
      period: { kind: 'custom', from: '2001-01-01', to: '2026-12-20' },
    });
  });

  it('shows Cycle settings only on This cycle and saves the picked day', async () => {
    const save = vi.fn(() => Promise.resolve());
    render(<Host initial={rolling('this-cycle')} onCycleStartDay={save} />);
    await userEvent.click(screen.getByRole('button', { name: 'Cycle settings' }));
    const dialog = await screen.findByRole('dialog', { name: 'Cycle' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Day 3' }));
    expect(save).toHaveBeenCalledWith(3);
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Cycle' })).toBeNull();
    });
    await pick('This month');
    expect(screen.queryByRole('button', { name: 'Cycle settings' })).toBeNull();
  });

  it('toasts a failed Cycle save and puts the day back', async () => {
    toast.error.mockClear();
    render(
      <Host
        initial={rolling('this-cycle')}
        onCycleStartDay={() => Promise.reject(new Error('refused'))}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Cycle settings' }));
    const dialog = await screen.findByRole('dialog', { name: 'Cycle' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Day 3' }));
    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(CYCLE_SAVE_FAILED_TEXT);
    });
    await userEvent.click(screen.getByRole('button', { name: 'Cycle settings' }));
    const reopened = await screen.findByRole('dialog', { name: 'Cycle' });
    expect(within(reopened).getByRole('button', { name: 'Day 25' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('re-resolves a rolling value from the device day after midnight, not the given ctx', async () => {
    resetDeviceClock();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      vi.setSystemTime(new Date('2027-02-01T03:58:00Z')); // Jan 31, 23:58 in Halifax
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      render(<Host initial={rolling('this-month')} />);
      act(() => {
        vi.advanceTimersByTime(2 * 60 * 1000);
      });
      await user.click(screen.getByRole('button', { name: 'Previous period' }));
      expect(screen.getByRole('button', { name: 'Period: Jan 2027' })).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  // jsdom has no layout, so the 320 px fit is held by the classes; the walk checks it on screen.
  it('wraps at 320 px: a flex-wrap row and a label that wraps instead of scrolling', () => {
    const long: ReportPeriod = {
      kind: 'fixed',
      period: { kind: 'custom', from: '2026-03-05' as never, to: '2026-11-28' as never },
    };
    render(<Host initial={long} />);
    const trigger = screen.getByRole('button', { name: /^Period: / });
    expect(trigger.parentElement).toHaveClass('flex', 'flex-wrap');
    expect(trigger.parentElement?.parentElement).toHaveClass('min-w-0');
    expect(trigger).toHaveClass('whitespace-normal', 'min-w-0', 'h-auto');
    expect(trigger).not.toHaveClass('whitespace-nowrap');
    expect(within(trigger).getByText(/2026/)).toHaveClass('min-w-0', 'break-words');
  });
});
