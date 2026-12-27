/** The Loan page's start row names the tax it carries (#710). */
import type { Statement } from '@/db';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SEED, storedTax, till } from './helpers/loan-tax-app';
import { openKeptApp } from './helpers/kept-app';
import { startClock } from './helpers/schedule-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const COMMA = [
  ['customNumberFormat', 'true'],
  ['thousandsSeparator', '.'],
  ['decimalSeparator', ','],
].map((params) => ({
  sql: 'INSERT INTO synced_settings (key, value, updated_at) VALUES (?, ?, 1)',
  params,
}));

async function page(currency: string, ...extra: Statement[]) {
  const app = await openKeptApp('/plan/loans/loan-1', [...SEED, ...till(currency), ...extra]);
  await screen.findByRole('heading', { name: 'Entries' });
  await app.settle();
  return within(screen.getByRole('region', { name: 'Entries' }));
}

describe('the start row of a Loan', () => {
  it.each([
    ['USD', 15000, /includes .*150\.00( [A-Z]{3})? tax/],
    ['EUR', 1234, /includes .*12\.34( [A-Z]{3})? tax/],
  ])('says the tax it includes (%s)', async (currency, minor, line) => {
    const rows = await page(currency, storedTax(minor));
    expect(rows.getByText(line)).toBeTruthy();
  });

  it('writes the figure with a decimal comma', async () => {
    const rows = await page('EUR', storedTax(123456), ...COMMA);
    expect(rows.getByText(/includes .*1\.234,56( [A-Z]{3})? tax/)).toBeTruthy();
  });

  it('says nothing with no tax or a zero tax', async () => {
    const rows = await page('USD', storedTax(0));
    expect(rows.queryByText(/includes .* tax/)).toBeNull();
  });
});

describe('"Taxed only" in the Entries list', () => {
  it.each([
    ['finds the start row with tax', [storedTax(15000)], 1],
    ['leaves out a start row without tax', [], 0],
  ])('%s', async (_, tax, count) => {
    const app = await openKeptApp('/entries?taxed=1', [...SEED, ...till(), ...tax]);
    await screen.findByRole('button', { name: 'Remove filter: Taxed only' });
    await app.settle();
    expect(screen.queryAllByRole('button', { name: /Till/ })).toHaveLength(count);
  });
});
