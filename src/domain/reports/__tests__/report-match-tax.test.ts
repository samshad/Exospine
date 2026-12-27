import { describe, expect, it } from 'vitest';

import {
  createCurrencyRegistry,
  DEFAULT_MARKS,
  EMPTY_REPORT_FILTER,
  ENTRY_KINDS,
  parseAccountId,
  reportEntryMatches,
  taxRateFromThousandths,
  type CurrencyCode,
  type Entry,
  type EntryKind,
  type ReportFilter,
  type ReportMatchContext,
  type ReportTaxChoice,
} from '../..';
import { account, category, day, standardEntry } from '../../__tests__/standard-entry-fixtures';
import { must } from '../../entries/__tests__/transfer-fixtures';

const registry = must(createCurrencyRegistry());
const cash = must(parseAccountId('cash'));
const food = category('food');

const ctx: ReportMatchContext = {
  period: { kind: 'month', from: day('2026-12-01'), to: day('2026-12-31') },
  accounts: new Map([[cash, account({ id: cash })]]),
  categories: new Map([[food.id, food]]),
  books: [],
  marks: DEFAULT_MARKS,
  info: (code: CurrencyCode) => must(registry.find(code)),
};

const taxed = (kind: EntryKind): Entry =>
  standardEntry({ accountId: cash, kind, taxRate: must(taxRateFromThousandths(13_000)) });
const matches = (e: Entry, tax: ReportTaxChoice): boolean => {
  const filter: ReportFilter = { ...EMPTY_REPORT_FILTER, tax };
  return reportEntryMatches(e, filter, ctx);
};
/** The kinds a report can count at all: the rest never match, whatever their tax. */
const sideKinds = ENTRY_KINDS.filter((kind) => matches(taxed(kind), { kind: 'any' }));

describe('tax stored on a kind that has none', () => {
  it.each(sideKinds)('%s: only a Standard Entry counts as taxed or at its rate', (kind) => {
    const standard = kind === 'standard';
    expect(matches(taxed(kind), { kind: 'with' })).toBe(standard);
    expect(matches(taxed(kind), { kind: 'without' })).toBe(!standard);
    expect(matches(taxed(kind), { kind: 'rate', rateText: '13' })).toBe(standard);
    // A rate that does not read narrows nothing.
    expect(matches(taxed(kind), { kind: 'rate', rateText: 'x' })).toBe(true);
  });

  it('covers the loan kinds a report counts', () => {
    expect(sideKinds).toEqual(['standard', 'loan-payment', 'loan-forgiveness']);
  });
});
