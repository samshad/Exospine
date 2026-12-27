import { accountPeriodTotals, type CurrencyCode, type Entry, type MinorUnits } from '@/domain';
import { testEntry } from '@/db/testing';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { AccountTotals } from '../components/AccountTotals';

const tax = (direction: 'inflow' | 'outflow', amount: number) =>
  testEntry({
    kind: 'tax-settlement',
    categoryId: null,
    direction,
    amount: amount as MinorUnits,
  });

function show(entries: Entry[], currency = 'CAD') {
  render(
    <AccountTotals totals={accountPeriodTotals(entries, [])} currency={currency as CurrencyCode} />,
  );
}

/** The text of the figure under a label. */
const figure = (label: string) => screen.getByText(label).nextElementSibling?.textContent;

describe('AccountTotals, tax payments and refunds (#706)', () => {
  it('shows a payment alone, as money out', () => {
    show([tax('outflow', 12000)]);
    expect(figure('Tax payments')).toMatch(/^[-−].*120\.00/);
    expect(screen.queryByText('Tax refunds')).toBeNull();
  });
  it('shows a refund alone', () => {
    show([tax('inflow', 8000)]);
    expect(figure('Tax refunds')).toMatch(/^[^-−]*80\.00/);
    expect(screen.queryByText('Tax payments')).toBeNull();
  });
  it('shows both in one box, each with its own figure', () => {
    show([tax('outflow', 12000), tax('inflow', 8000)]);
    expect(figure('Tax payments')).toContain('120.00');
    expect(figure('Tax refunds')).toContain('80.00');
    expect(screen.getByText('Tax payments').parentElement).toBe(
      screen.getByText('Tax refunds').parentElement,
    );
  });
  it('shows nothing about tax without such a row', () => {
    show([]);
    expect(screen.queryByText(/^Tax/)).toBeNull();
  });
  it('writes a currency with no decimals', () => {
    show([tax('outflow', 12000)], 'JPY');
    expect(figure('Tax payments')).toContain('12,000');
    expect(figure('Tax payments')).not.toContain('.');
  });
  it('writes a currency with three decimals', () => {
    show([tax('inflow', 120005)], 'KWD');
    expect(figure('Tax refunds')).toContain('120.005');
  });
});
