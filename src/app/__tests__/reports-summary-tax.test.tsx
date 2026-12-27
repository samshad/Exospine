/** The Summary report shows tax payments and refunds on their own rows (#706). */
import { entrySeed, testEntry } from '@/db/testing';
import type { BookId, CategoryId, CivilDate, CurrencyCode, EntryId, MinorUnits } from '@/domain';
import * as downloadMod from '@/shared/lib/download-csv';
import { mockMediaWidth } from '@/test/mock-media-width';
import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { ONBOARDED } from './helpers/render-app';
import { block, endSummaryDay, openSummary, row, startSummaryDay } from './helpers/summary-screen';
import { DOLLARS, SUMMARY_SEED } from './helpers/summary-seed';
import { BUSINESS_SEED, SHOP } from './helpers/tax-entry-seed';

beforeEach(() => {
  startSummaryDay();
});
afterEach(() => {
  vi.restoreAllMocks();
  endSummaryDay();
});

/** A stored tax payment (`amount` above 0) or refund (below 0), 10 Dec 2026, from Cash. */
const tax = (id: string, amount: number, over: Parameters<typeof testEntry>[0] = {}) =>
  testEntry({
    id: id as EntryId,
    title: id,
    kind: 'tax-settlement',
    direction: amount < 0 ? 'inflow' : 'outflow',
    amount: Math.abs(amount) as MinorUnits,
    categoryId: null,
    taxFilingId: 'q3',
    occurredOn: '2026-12-10' as CivilDate,
    ...over,
  });

const USD = { accountId: DOLLARS, currency: 'USD' as CurrencyCode };

const openWith = (entries: Parameters<typeof entrySeed>[0], path = '/reports/summary') =>
  openSummary(path, [...SUMMARY_SEED, ...entrySeed(entries)]);

const terms = async (currency: string) =>
  within(await block(currency))
    .getAllByRole('term')
    .map((term) => term.textContent);

describe('Summary and tax payments', () => {
  it('shows the payment under Net and leaves Income, Expense and Net as they were', async () => {
    openWith([tax('paid', 12000)]);
    expect(await row('CAD', 'Tax payments')).toBe('Tax payments$120.00 CAD');
    expect(await row('CAD', 'Income')).toBe('Income$500.00 CAD');
    expect(await row('CAD', 'Expense')).toBe('Expense$15.00 CAD');
    expect(await row('CAD', 'Net')).toBe('Net+\u2060$485.00 CAD');
    expect((await terms('CAD')).slice(0, 4)).toEqual(['Income', 'Expense', 'Net', 'Tax payments']);
    expect(await block('CAD')).not.toHaveTextContent('Tax refunds');
    expect(await block('USD')).not.toHaveTextContent('Tax payments');
  });

  it('shows the block with zeros for a payment and nothing else', async () => {
    openSummary('/reports/summary', [...ONBOARDED, ...entrySeed([tax('paid', 12000)])]);
    expect(await row('CAD', 'Tax payments')).toBe('Tax payments$120.00 CAD');
    expect(await row('CAD', 'Income')).toBe('Income$0.00 CAD');
    expect(await row('CAD', 'Expense')).toBe('Expense$0.00 CAD');
    expect(await row('CAD', 'Net')).toBe('Net$0.00 CAD');
    expect(screen.queryByText('Nothing to summarise')).toBeNull();
  });

  it('shows a refund, and both rows together', async () => {
    openWith([tax('back', -8000), tax('paid', 12000, USD), tax('got', -500, USD)]);
    expect(await row('CAD', 'Tax refunds')).toBe('Tax refunds$80.00 CAD');
    expect(await block('CAD')).not.toHaveTextContent('Tax payments');
    expect(await row('USD', 'Tax payments')).toBe('Tax payments$120.00 USD');
    expect(await row('USD', 'Tax refunds')).toBe('Tax refunds$5.00 USD');
    expect((await terms('USD')).slice(2, 5)).toEqual(['Net', 'Tax payments', 'Tax refunds']);
  });

  it('keeps Balance Corrections out of every figure', async () => {
    openWith([
      tax('paid', 12000),
      testEntry({
        id: 'fix' as EntryId,
        kind: 'balance-correction',
        categoryId: null,
        direction: 'inflow',
        amount: 99900 as MinorUnits,
      }),
    ]);
    expect(await row('CAD', 'Income')).toBe('Income$500.00 CAD');
    expect(await block('CAD')).not.toHaveTextContent('999.00');
  });

  it('says a total too large to show as the other totals do', async () => {
    const most = Number.MAX_SAFE_INTEGER;
    openWith([tax('one', most), tax('two', most)]);
    expect(await row('CAD', 'Tax payments')).toBe('Tax paymentsToo large to show');
    expect(screen.getByRole('link', { name: /largest/i })).toBeVisible();
  });

  it('shows the rows at 320 px', async () => {
    mockMediaWidth(320);
    openWith([tax('paid', 12000)]);
    const term = within(await block('CAD')).getByText('Tax payments', { selector: 'dt' });
    expect(term.parentElement?.className).toContain('flex-wrap');
  });
});

describe('Summary and tax payments, narrowed', () => {
  const inShop = [
    ...ONBOARDED,
    ...BUSINESS_SEED,
    ...entrySeed([tax('shop', 7000, { bookId: SHOP.id })]),
  ];

  it('counts by Book', async () => {
    openSummary('/reports/summary', [...inShop, ...entrySeed([tax('home', 12000)])]);
    expect(await row('CAD', 'Tax payments')).toBe('Tax payments$190.00 CAD');
    act(() => {
      useBookScopeStore.setState({ scope: { kind: 'one', bookId: 'home' as BookId } });
    });
    await waitFor(async () => {
      expect(await row('CAD', 'Tax payments')).toBe('Tax payments$120.00 CAD');
    });
  });

  it('counts by Account', async () => {
    openWith([tax('cash', 12000), tax('dollar', 500, USD)], '/reports/summary?accounts=acc-usd');
    expect(await row('USD', 'Tax payments')).toBe('Tax payments$5.00 USD');
    expect(screen.queryByRole('region', { name: 'CAD' })).toBeNull();
  });

  it('counts by dates', async () => {
    const november = tax('old', 3000, { occurredOn: '2026-11-10' as CivilDate });
    openWith([tax('paid', 12000), november], '/reports/summary?period=2026-11');
    expect(await row('CAD', 'Tax payments')).toBe('Tax payments$30.00 CAD');
  });

  it('has no line under a Category chip', async () => {
    openWith([tax('paid', 12000)], `/reports/summary?categories=${'cat-groceries' as CategoryId}`);
    expect(await block('CAD')).not.toHaveTextContent('Tax payments');
  });
});

describe('the Summary file and tax payments', () => {
  async function fileOf(seed: Parameters<typeof openSummary>[1]) {
    const download = vi.spyOn(downloadMod, 'downloadCsvFile').mockImplementation(() => undefined);
    const opened = openSummary('/reports/summary', seed);
    await block('CAD');
    await opened.user.click(await screen.findByRole('button', { name: 'Download CSV' }));
    await waitFor(() => {
      expect(download).toHaveBeenCalledTimes(1);
    });
    const csv = download.mock.calls[0]?.[1] ?? '';
    opened.unmount();
    vi.restoreAllMocks();
    return csv;
  }

  it.each([
    ['beside other money in that currency', tax('paid', 12000)],
    [
      'in a second currency that has nothing else',
      tax('far', 900, { currency: 'EUR' as CurrencyCode }),
    ],
  ])('is the same with a tax row %s', async (_, extra) => {
    const plain = await fileOf(SUMMARY_SEED);
    const taxed = await fileOf([...SUMMARY_SEED, ...entrySeed([extra])]);
    expect(taxed).toBe(plain);
  });

  it('makes no file when tax payments are all there is', async () => {
    const download = vi.spyOn(downloadMod, 'downloadCsvFile').mockImplementation(() => undefined);
    const { user } = openSummary('/reports/summary', [
      ...ONBOARDED,
      ...entrySeed([tax('paid', 12000)]),
    ]);
    await block('CAD');
    await user.click(screen.getByRole('button', { name: 'Download CSV' }));
    expect(await screen.findByText('Nothing to download for this period.')).toBeVisible();
    expect(download).not.toHaveBeenCalled();
  });
});
