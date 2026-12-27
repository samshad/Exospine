import { entrySeed, testEntry } from '@/db/testing';
import type { CategoryId, CivilDate, EntryId, MinorUnits } from '@/domain';
import * as downloadMod from '@/shared/lib/download-csv';
import { moneyText } from '@/test/money-text';
import { screen, waitFor, within } from '@testing-library/react';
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
  vi.restoreAllMocks();
  vi.useRealTimers();
  window.sessionStorage.clear();
});

const row = (id: string, category: string, cents: number, over = {}) =>
  testEntry({
    id: id as EntryId,
    title: id,
    occurredOn: '2026-12-04' as CivilDate,
    categoryId: category as CategoryId,
    amount: cents as MinorUnits,
    ...over,
  });
const coat = row('coat', 'cat-shopping', 20000, { direction: 'inflow' });

async function open(entries: ReturnType<typeof row>[]) {
  const download = vi.spyOn(downloadMod, 'downloadCsvFile').mockImplementation(() => undefined);
  renderApp({
    path: '/reports/category',
    from: '/overview',
    historyKey: 'k1',
    seed: [...ONBOARDED, ...entrySeed(entries)],
  });
  await screen.findByText('Spent in December');
  return { download, user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }) };
}

const benchmarks = () =>
  within(screen.getByRole('region', { name: 'Category Benchmarks · Current vs Rolling Average' }));
const chart = () => within(screen.getByRole('group', { name: 'Where the money goes' }));
const tile = () => screen.getByText('Spent in December').parentElement;

describe('Category report with Categories whose Refunds are larger (#747)', () => {
  it('lists them unfolded, so the list adds up to the total; the chart draws parts above 0', async () => {
    const { user, download } = await open([
      row('shirt', 'cat-shopping', 5000),
      coat,
      row('food', 'cat-groceries', 10000),
    ]);
    expect(tile()).toHaveTextContent(moneyText('−$50.00 CAD'));
    const items = benchmarks().getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('Groceries');
    expect(items[0]).toHaveTextContent('$100.00 CAD');
    expect(items[1]).toHaveTextContent('Shopping');
    expect(items[1]).toHaveTextContent(moneyText('−$150.00 CAD'));
    expect(screen.queryByRole('button', { name: /more with zero/ })).not.toBeInTheDocument();
    expect(chart().getAllByRole('button')).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: 'Download CSV' }));
    await waitFor(() => {
      expect(download).toHaveBeenCalledTimes(1);
    });
    expect(download.mock.calls[0]?.[1]).toContain('2026-12,expense,CAD,Shopping,-150.00,,12,');
  });

  it('shows the list and an empty chart for a month of refunds only', async () => {
    const { user } = await open([coat]);
    expect(tile()).toHaveTextContent(moneyText('−$200.00 CAD'));
    expect(benchmarks().getAllByRole('listitem')).toHaveLength(1);
    expect(chart().queryAllByRole('button')).toHaveLength(0);
    for (const view of ['Boxes', 'Pie', 'Bars']) {
      await user.click(screen.getByRole('radio', { name: view }));
      expect(chart().queryAllByRole('button')).toHaveLength(0);
    }
    await user.click(benchmarks().getByRole('button', { name: 'Shopping' }));
    expect(benchmarks().getByRole('button', { name: 'Shopping' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });
});
