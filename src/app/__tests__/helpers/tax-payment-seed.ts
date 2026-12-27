/** Stored filings and tax payments, and what the Tax page shows of them (#706). */
import type { Statement } from '@/db';
import { entrySeed, testEntry } from '@/db/testing';
import type { AccountId, CurrencyCode, Entry, EntryId, FiledFigure, MinorUnits } from '@/domain';
import { screen } from '@testing-library/react';

import { SHOP, taxSeed } from './tax-entry-seed';
import { open, q3 } from './tax-filing-screen';

/** One currency's kept figures: a positive `net` is owed, a negative one comes back. */
export const figure = (net: number, currency = 'CAD'): FiledFigure => ({
  currency: currency as CurrencyCode,
  collected: Math.max(net, 0) as MinorUnits,
  paid: Math.max(-net, 0) as MinorUnits,
  income: 0 as MinorUnits,
  expenses: 0 as MinorUnits,
});

let made = 0;

/** A stored payment (`amount` above 0) or refund (below 0) of the filing `filingId`. */
export function settled(amount: number, over: Partial<Entry> = {}, filingId = 'q3'): Entry {
  made += 1;
  return testEntry({
    id: `paid-${String(made)}` as EntryId,
    title: `Settlement ${String(made)}`,
    kind: 'tax-settlement',
    direction: amount < 0 ? 'inflow' : 'outflow',
    amount: Math.abs(amount) as MinorUnits,
    accountId: 'biz' as AccountId,
    bookId: SHOP.id,
    categoryId: null,
    taxFilingId: filingId,
    ...over,
  });
}

/** The page with the Q3 filing kept with `figures`, and its payments. */
export const openPaid = (
  figures: readonly FiledFigure[] | null,
  payments: readonly Entry[] = [],
  more: readonly Statement[] = [],
) =>
  open(undefined, {
    only: taxSeed(q3({ filedFigures: figures }), ...more, ...entrySeed(payments)),
  });

/** The lines that say what was paid or received, in the page's order. */
export function paidLinesShown(): (string | null)[] {
  // By text, so that the page is still read while the window hides it from screen readers.
  const found = screen.queryAllByText(/^(Paid|Received) /, { selector: 'p' });
  return found.map((line) => line.textContent);
}

/** The words of the "Record" buttons, in the page's order. */
export const recordButtons = (): (string | null)[] =>
  screen.queryAllByRole('button', { name: /^Record / }).map((button) => button.textContent);

/** Waits until the filing is drawn with its payments read. */
export const drawn = () => screen.findByRole('button', { name: /^Unmark/ });
