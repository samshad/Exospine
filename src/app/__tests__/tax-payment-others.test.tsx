// @vitest-environment jsdom
/** The paid lines of other filings, under Filters, and in any currency and number format (#706). */
import type { Statement } from '@/db';
import { accountStatement, entrySeed, testAccount } from '@/db/testing';
import { upsertCustomCurrencyStatement } from '@/db/repositories/custom-currency-repository';
import { type AccountId, type CurrencyCode, type MinorUnits, utcMillis } from '@/domain';
import { cleanup, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { applyFilter } from './helpers/filed-figures-screen';
import { startClock } from './helpers/schedule-app';
import { sale, taxSeed } from './helpers/tax-entry-seed';
import { filed, open, report, settle } from './helpers/tax-filing-screen';
import {
  drawn,
  figure,
  openPaid,
  paidLinesShown,
  recordButtons,
  settled,
} from './helpers/tax-payment-seed';

beforeEach(startClock);
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const july = (net: number | null) =>
  filed('jul', '2026-07-01', '2026-07-31', {
    filedFigures: net === null ? null : [figure(net)],
  });
const otherFiling = async () => {
  const list = within(await report()).findByRole('list', { name: 'Other filings in this period' });
  return within(await list).getByRole('listitem');
};

describe('"Other filings in this period"', () => {
  it('shows what is paid and the button when the filing keeps figures', async () => {
    open(undefined, {
      only: taxSeed(july(12000), ...entrySeed([settled(10000, {}, 'jul')])),
    });
    const row = await otherFiling();
    expect(await within(row).findByText('Paid $100.00 CAD, $20.00 CAD left')).toBeInTheDocument();
    expect(within(row).getByRole('button', { name: /^Record payment/ })).toBeInTheDocument();
    expect(recordButtons()).toEqual(['Record payment']);
  });

  it('shows only what is paid, and no button, when none are kept', async () => {
    open(undefined, {
      only: taxSeed(july(null), ...entrySeed([sale('Sale'), settled(12000, {}, 'jul')])),
    });
    const row = await otherFiling();
    expect(await within(row).findByText('Paid $120.00 CAD')).toBeInTheDocument();
    expect(recordButtons()).toEqual([]);
  });
});

describe('While Filters are on', () => {
  it('shows the same line and button for a filing with kept figures', async () => {
    const app = openPaid([figure(12000)], [settled(10000)]);
    await drawn();
    const line = ['Paid $100.00 CAD, $20.00 CAD left'];
    await vi.waitFor(() => {
      expect(paidLinesShown()).toEqual(line);
    });

    await applyFilter(app, 'Business Chequing');

    expect(await within(await report()).findByText('1 extra filter on')).toBeVisible();
    await settle();
    expect(paidLinesShown()).toEqual(line);
    expect(recordButtons()).toEqual(['Record payment']);
  });

  it('shows only what is paid, and no button, for a filing with none kept', async () => {
    const app = openPaid(null, [sale('Sale'), settled(12000)]);
    await drawn();
    // Compared with today's 13.00 of tax while the page is whole.
    const whole = ['Paid $120.00 CAD, $107.00 CAD more than owed'];
    await vi.waitFor(() => {
      expect(paidLinesShown()).toEqual(whole);
    });

    await applyFilter(app, 'Business Chequing');

    await vi.waitFor(() => {
      expect(paidLinesShown()).toEqual(['Paid $120.00 CAD']);
    });
    expect(recordButtons()).toEqual([]);
  });
});

it('shows only what is paid when today’s figures are too large', async () => {
  const most = 9_000_000_000_000_000 as MinorUnits;
  const huge = (id: string) => sale(id, { amount: most, taxAmount: most });
  openPaid(null, [huge('one'), huge('two'), settled(12000)]);
  await drawn();
  await settle();
  await vi.waitFor(() => {
    expect(paidLinesShown()).toEqual(['Paid $120.00 CAD']);
  });
  expect(recordButtons()).toEqual([]);
});

const account = (id: string, currency: string): Statement =>
  accountStatement(
    testAccount({ id: id as AccountId, name: id, currency: currency as CurrencyCode }),
  );
const coin = upsertCustomCurrencyStatement(
  { id: 'cc-1', code: 'XCN' as CurrencyCode, name: 'Coin', symbol: 'X', exponent: 4 },
  utcMillis(1),
);
const paidFrom = (amount: number, currency: string) =>
  settled(amount, { accountId: currency as AccountId, currency: currency as CurrencyCode });
const setting = (key: string, value: string): Statement => ({
  sql: 'INSERT INTO synced_settings (key, value, updated_at) VALUES (?, ?, 1)',
  params: [key, value],
});

it('writes each currency with its own decimals', async () => {
  openPaid(
    [figure(12000, 'BHD'), figure(12000, 'JPY'), figure(12000, 'XCN')],
    [paidFrom(10000, 'BHD'), paidFrom(10000, 'JPY'), paidFrom(10000, 'XCN')],
    [coin, account('BHD', 'BHD'), account('JPY', 'JPY'), account('XCN', 'XCN')],
  );
  await drawn();
  await settle();
  expect(paidLinesShown()).toEqual([
    'Paid 10.000 BHD, 2.000 BHD left',
    'Paid ¥10,000 JPY, ¥2,000 JPY left',
    'Paid X1.0000 XCN, X0.2000 XCN left',
  ]);
});

it('writes the amounts in the chosen number format', async () => {
  openPaid(
    [figure(1234567)],
    [settled(1000000)],
    [
      setting('customNumberFormat', 'true'),
      setting('thousandsSeparator', '.'),
      setting('decimalSeparator', ','),
    ],
  );
  await drawn();
  await settle();
  expect(paidLinesShown()).toEqual(['Paid $10.000,00 CAD, $2.345,67 CAD left']);
});
