import type { Statement } from '@/db';
import { accountStatement, entrySeed, testAccount, testEntry } from '@/db/testing';
import type { AccountId, CategoryId, CivilDate, EntryId, MinorUnits } from '@/domain';
import { moneyText } from '@/test/money-text';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const DAY_25: Statement = {
  sql: "INSERT INTO synced_settings (key, value, updated_at) VALUES ('cycleStartDay', '25', 1)",
  params: [],
};

function expense(id: string, amount: number, date: string): Statement[] {
  return entrySeed([
    testEntry({
      id: id as EntryId,
      accountId: 'chq' as AccountId,
      amount: amount as MinorUnits,
      occurredOn: date as CivilDate,
      direction: 'outflow',
      categoryId: 'cat-groceries' as CategoryId,
    }),
  ]);
}

const SEED: readonly Statement[] = [
  ...ONBOARDED,
  accountStatement(testAccount({ id: 'chq' as AccountId, name: 'Chequing' })),
  ...expense('in-cycle', 6000, '2026-12-26'),
  ...expense('late-nov', 1000, '2026-11-30'),
];

beforeEach(() => {
  vi.setSystemTime(new Date('2026-12-27T15:00:00Z')); // Dec 27, 11:00 in Halifax
});
afterEach(() => {
  vi.useRealTimers();
});

const DEC_25 = 'Dec 25, 2026 – Jan 24, 2027';
const NOV_25 = 'Nov 25, 2026 – Dec 24, 2026';

async function expenseTotal(text: string) {
  const stat = (await screen.findByText('Expense', { selector: 'dt' })).parentElement;
  if (stat === null) throw new Error('missing');
  await waitFor(() => {
    expect(within(stat).getByText(text)).toBeInTheDocument();
  });
}

async function pickDay25(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Cycle settings' }));
  const dialog = await screen.findByRole('dialog', { name: 'Cycle' });
  await user.click(within(dialog).getByRole('button', { name: 'Day 25' }));
  return dialog;
}

describe('Account details on a Cycle', () => {
  it('saves the start day, closes the dialog and shows the Cycle holding today (D1, D2)', async () => {
    let opened: Awaited<ReturnType<ReturnType<typeof memoryStart>>> | undefined;
    const start = memoryStart(SEED);
    const { router } = renderApp({
      path: '/accounts/chq',
      start: async () => (opened ??= await start()),
    });
    const user = userEvent.setup();
    await screen.findByText('Dec 2026');
    await user.click(screen.getByRole('tab', { name: 'Cycle' }));
    expect(screen.getByText('Dec 1, 2026 – Dec 31, 2026')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Cycle settings' }));
    const dialog = await screen.findByRole('dialog', { name: 'Cycle' });
    const list = within(dialog).getByRole('list', { name: 'Cycle start day' });
    expect(within(list).getAllByRole('button')).toHaveLength(31);
    expect(within(list).getByRole('button', { name: 'Day 1' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await user.click(within(list).getByRole('button', { name: 'Day 25' }));

    expect(await screen.findByText(DEC_25)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByText('Saved')).toBeNull();
    expect(router.state.location.search).toBe('?period=cycle');
    if (opened?.kind !== 'ready') throw new Error('database not ready');
    const rows = await opened.database.client.query(
      "SELECT key, value FROM synced_settings WHERE key = 'cycleStartDay'",
    );
    expect(rows).toEqual([{ key: 'cycleStartDay', value: '25' }]);
    await expenseTotal(moneyText('−$60.00 CAD'));
  });

  it('shows the Cycle that holds the first day of the period in view, from a past Month or All time', async () => {
    renderApp({ path: '/accounts/chq?period=2025-03', seed: [...SEED, DAY_25] });
    const user = userEvent.setup();
    await screen.findByText('Mar 2025');
    await user.click(screen.getByRole('tab', { name: 'Cycle' }));
    expect(await screen.findByText('Feb 25, 2025 – Mar 24, 2025')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'All time' }));
    await user.click(screen.getByRole('tab', { name: 'Cycle' }));
    expect(await screen.findByText(DEC_25)).toBeInTheDocument();
  });

  it('opens the Cycle holding today when going from this Month to Cycle on stored day 25', async () => {
    renderApp({ path: '/accounts/chq', seed: [...SEED, DAY_25] });
    const user = userEvent.setup();
    await screen.findByText('Dec 2026');
    await user.click(screen.getByRole('tab', { name: 'Cycle' }));
    expect(await screen.findByText(DEC_25)).toBeInTheDocument();
  });

  it('goes from the Cycle holding today to the Month and Year of today, not of its first day', async () => {
    const day28: Statement = {
      sql: "INSERT INTO synced_settings (key, value, updated_at) VALUES ('cycleStartDay', '28', 1)",
      params: [],
    };
    renderApp({ path: '/accounts/chq?period=cycle', seed: [...SEED, day28] });
    const user = userEvent.setup();
    const holdingToday = 'Nov 28, 2026 – Dec 27, 2026';
    await screen.findByText(holdingToday);
    await user.click(screen.getByRole('tab', { name: 'Month' }));
    expect(await screen.findByText('Dec 2026')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Cycle' }));
    await screen.findByText(holdingToday);
    await user.click(screen.getByRole('tab', { name: 'Year' }));
    expect(await screen.findByText('2026')).toBeInTheDocument();
  });

  it('goes from a past Cycle to the Month holding its first day', async () => {
    renderApp({ path: '/accounts/chq?period=cycle-2026-03-25', seed: [...SEED, DAY_25] });
    const user = userEvent.setup();
    await screen.findByText('Mar 25, 2026 – Apr 24, 2026');
    await user.click(screen.getByRole('tab', { name: 'Month' }));
    expect(await screen.findByText('Mar 2026')).toBeInTheDocument();
  });

  it('goes from a past Year to a Month, Cycle on its first day, and from All time to today', async () => {
    renderApp({ path: '/accounts/chq?period=2025', seed: [...SEED, DAY_25] });
    const user = userEvent.setup();
    await screen.findByText('2025');
    await user.click(screen.getByRole('tab', { name: 'Month' }));
    expect(await screen.findByText('Jan 2025')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'All time' }));
    await user.click(screen.getByRole('tab', { name: 'Month' }));
    expect(await screen.findByText('Dec 2026')).toBeInTheDocument();
  });

  it('re-cuts a past Cycle on the new start day, keeping the date in view', async () => {
    const { router } = renderApp({
      path: '/accounts/chq?period=cycle-2026-11-25',
      seed: [...SEED, DAY_25],
    });
    const user = userEvent.setup();
    await screen.findByText(NOV_25);
    await user.click(screen.getByRole('button', { name: 'Cycle settings' }));
    const dialog = await screen.findByRole('dialog', { name: 'Cycle' });
    await user.click(within(dialog).getByRole('button', { name: 'Day 10' }));
    expect(await screen.findByText('Nov 10, 2026 – Dec 9, 2026')).toBeInTheDocument();
    expect(router.state.location.search).toBe('?period=cycle-2026-11-10');
  });

  it('shows nothing of the page until the start day is read, never the day-1 Cycle', async () => {
    let release: () => void = () => undefined;
    const until = new Promise<void>((resolve) => {
      release = resolve;
    });
    const controlled = controlledStart([...SEED, DAY_25]);
    const { router } = renderApp({ path: '/accounts', start: controlled.start });
    await screen.findByRole('heading', { name: 'Chequing' });
    controlled.control.holdReads = { match: /FROM synced_settings WHERE key = \?/, until };
    await act(async () => {
      await router.navigate('/accounts/chq?period=cycle');
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(screen.queryByRole('tab', { name: 'Cycle' })).toBeNull();
    expect(screen.queryByText('Dec 1, 2026 – Dec 31, 2026')).toBeNull();
    release();
    expect(await screen.findByText(DEC_25)).toBeInTheDocument();
  });

  it('follows a start day changed behind the open screen once its read returns it', async () => {
    const controlled = controlledStart(SEED);
    renderApp({ path: '/accounts/chq?period=cycle', start: controlled.start });
    await screen.findByText('Dec 1, 2026 – Dec 31, 2026');
    await pickDay25(userEvent.setup());
    expect(await screen.findByText(DEC_25)).toBeInTheDocument();
    await controlled.write([
      { sql: "UPDATE synced_settings SET value = '10' WHERE key = 'cycleStartDay'", params: [] },
    ]);
    act(() => {
      window.dispatchEvent(new Event('visibilitychange'));
    });
    expect(await screen.findByText('Dec 10, 2026 – Jan 9, 2027')).toBeInTheDocument();
  });

  it('steps one Cycle at a time on the stored start day and stops at the Cycle holding today', async () => {
    const { router } = renderApp({ path: '/accounts/chq?period=cycle', seed: [...SEED, DAY_25] });
    const user = userEvent.setup();
    expect(await screen.findByText(DEC_25)).toBeInTheDocument();
    expect(screen.queryByText('Dec 1, 2026 – Dec 31, 2026')).toBeNull();
    expect(screen.getByRole('button', { name: 'Next cycle' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );

    await user.click(screen.getByRole('button', { name: 'Previous cycle' }));
    expect(await screen.findByText(NOV_25)).toBeInTheDocument();
    expect(router.state.location.search).toBe('?period=cycle-2026-11-25');
    await expenseTotal(moneyText('−$10.00 CAD'));
    await user.click(screen.getByRole('button', { name: 'Previous cycle' }));
    expect(await screen.findByText('Oct 25, 2026 – Nov 24, 2026')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next cycle' }));
    expect(await screen.findByText(NOV_25)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next cycle' }));
    expect(await screen.findByText(DEC_25)).toBeInTheDocument();
    expect(router.state.location.search).toBe('?period=cycle');
  });

  it('opens the Cycle named in the address on reload', async () => {
    renderApp({ path: '/accounts/chq?period=cycle-2026-11-25', seed: [...SEED, DAY_25] });
    expect(await screen.findByText(NOV_25)).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Cycle' })).toHaveAttribute('aria-selected', 'true');
  });

  it('leaves the start day alone on Esc and shows the stored day pressed', async () => {
    renderApp({ path: '/accounts/chq?period=cycle', seed: [...SEED, DAY_25] });
    const user = userEvent.setup();
    await screen.findByText(DEC_25);
    await user.click(screen.getByRole('button', { name: 'Cycle settings' }));
    const dialog = await screen.findByRole('dialog', { name: 'Cycle' });
    expect(within(dialog).getByRole('button', { name: 'Day 25' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(screen.getByText(DEC_25)).toBeInTheDocument();
  });

  it('shows the failure and goes back to the stored day when the write is refused', async () => {
    const controlled = controlledStart(SEED);
    renderApp({ path: '/accounts/chq?period=cycle', start: controlled.start });
    const user = userEvent.setup();
    await screen.findByText('Dec 1, 2026 – Dec 31, 2026');
    controlled.stop();
    await pickDay25(user);
    expect(await screen.findByText('Could not save your cycle start day.')).toBeVisible();
    expect(await screen.findByText('Dec 1, 2026 – Dec 31, 2026')).toBeInTheDocument();
    expect(screen.queryByText(DEC_25)).toBeNull();
  });

  it('shows its load error with Retry when the start day cannot be read, and no Cycle until then', async () => {
    const controlled = controlledStart(SEED);
    const { router } = renderApp({ path: '/accounts', start: controlled.start });
    const user = userEvent.setup();
    await screen.findByRole('heading', { name: 'Chequing' });
    controlled.control.failReads = /FROM synced_settings WHERE key = \?/;
    await act(async () => {
      await router.navigate('/accounts/chq?period=cycle');
    });
    expect(await screen.findByText('Could not load this Account.')).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Cycle' })).toBeNull();
    controlled.control.failReads = null;
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Dec 1, 2026 – Dec 31, 2026')).toBeInTheDocument();
  });
});
