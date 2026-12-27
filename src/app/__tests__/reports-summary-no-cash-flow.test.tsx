import { accountStatement, entrySeed, testAccount, testEntry } from '@/db/testing';
import type { AccountId, CivilDate, CurrencyCode, EntryId, MinorUnits } from '@/domain';
import * as downloadMod from '@/shared/lib/download-csv';
import { screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';
import { block, endSummaryDay, openSummary, startSummaryDay } from './helpers/summary-screen';

const USD = 'USD' as CurrencyCode;
const DOLLARS = 'acc-usd' as AccountId;
const row = (id: string, over: Parameters<typeof testEntry>[0]) =>
  testEntry({ id: id as EntryId, title: id, occurredOn: '2026-12-03' as CivilDate, ...over });

/** A USD Account that holds nothing but its opening balance. */
const OPENING = [
  accountStatement(testAccount({ id: DOLLARS, name: 'Dollars', currency: USD })),
  ...entrySeed([
    row('Opening', {
      accountId: DOLLARS,
      currency: USD,
      kind: 'balance-correction',
      categoryId: null,
      direction: 'inflow',
      amount: 50000 as MinorUnits,
    }),
  ]),
];

beforeEach(() => {
  startSummaryDay();
});
afterEach(() => {
  vi.restoreAllMocks();
  endSummaryDay();
});

/** The currency rows of the Summary file, once `shown` is drawn. */
async function fileRows(entries: Parameters<typeof entrySeed>[0], shown: string) {
  const download = vi.spyOn(downloadMod, 'downloadCsvFile').mockImplementation(() => undefined);
  const { user } = openSummary('/reports/summary', [
    ...ONBOARDED,
    ...OPENING,
    ...entrySeed(entries),
  ]);
  await block(shown);
  await user.click(screen.getByRole('button', { name: 'Download CSV' }));
  await waitFor(() => {
    expect(download).toHaveBeenCalledTimes(1);
  });
  const lines = (download.mock.calls[0]?.[1] ?? '').split('\r\n');
  return lines.slice(1).filter((line) => line !== '');
}

describe('Summary with a currency that has only a Balance Correction', () => {
  it('leaves that currency out, as Overview does', async () => {
    openSummary('/reports/summary', [
      ...ONBOARDED,
      ...OPENING,
      ...entrySeed([row('Food', { amount: 1500 as MinorUnits })]),
    ]);
    await block('CAD');
    expect(screen.queryByRole('region', { name: 'USD' })).toBeNull();
  });

  it('keeps a currency that also has an Entry, without the correction in its figures', async () => {
    openSummary('/reports/summary', [
      ...ONBOARDED,
      ...OPENING,
      ...entrySeed([
        row('Lunch', { accountId: DOLLARS, currency: USD, amount: 1500 as MinorUnits }),
      ]),
    ]);
    const dollars = await block('USD');
    expect(dollars).toHaveTextContent('Income$0.00');
    expect(dollars).toHaveTextContent('Expense$15.00');
  });

  it('has no row for that currency in the file', async () => {
    const rows = await fileRows([row('Food', { amount: 1500 as MinorUnits })], 'CAD');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatch(/^2026-12-01,2026-12-31,CAD,0\.00,15\.00,-15\.00,/);
  });

  it('keeps the row of a currency that also has an Entry, without the correction', async () => {
    const lunch = row('Lunch', { accountId: DOLLARS, currency: USD, amount: 1500 as MinorUnits });
    const rows = await fileRows([lunch], 'USD');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatch(/^2026-12-01,2026-12-31,USD,0\.00,15\.00,-15\.00,/);
  });

  it('says there is nothing to summarise when nothing else happened', async () => {
    openSummary('/reports/summary', [...ONBOARDED, ...OPENING]);
    expect(await screen.findByText('Nothing to summarise')).toBeVisible();
  });

  it('Overview says there was no income or spending', async () => {
    renderApp({ path: '/overview', seed: [...ONBOARDED, ...OPENING] });
    expect(await screen.findByText('No income or spending this month.')).toBeVisible();
  });
});
