/** The seeded Custom report that the tests of its category search open (#988). */
import type { Statement } from '@/db';
import type { CategoryId } from '@/domain';
import { screen, waitFor } from '@testing-library/react';
import { expect } from 'vitest';

import { FULL_PERSON } from './category-picker';
import { openReport, spent } from './report-category-filter';
import { startWritten } from './summary-screen';

export const PAGE = '/reports/custom?period=rp-this-month&view=list';
const sub = (id: string) => ({ subcategoryId: id as CategoryId });

// All: 630.00. Groceries 70.00 (bare 10, Supermarket 20, Bakery 40), Health 80, Pets 320.
const ENTRIES = [
  ...spent('Bare', 'cat-groceries', 1000),
  ...spent('Market', 'cat-groceries', 2000, sub('cat-groceries-supermarket')),
  ...spent('Bread', 'cat-groceries', 4000, sub('cat-groceries-bakery')),
  ...spent('Dentist', 'cat-health', 8000, sub('cat-health-dentist')),
  ...spent('Rent', 'cat-housing', 16000),
  ...spent('Kibble', 'cat-pets', 32000),
];
export const SEED = [...FULL_PERSON, ...ENTRIES];

export const panelOf = () => screen.findByRole('complementary', { name: 'Report Filters' });

export async function opened(seed: readonly Statement[] = SEED) {
  const report = openReport(PAGE, seed);
  await startWritten(report.router());
  return { report, panel: await panelOf() };
}

/** The "Expense" tile. */
export const expectExpense = (amount: string) =>
  waitFor(() => {
    const tile = screen.getByText('Expense', { selector: 'p' }).parentElement;
    expect(tile?.textContent).toBe(`Expense$${amount} CAD`);
  });
