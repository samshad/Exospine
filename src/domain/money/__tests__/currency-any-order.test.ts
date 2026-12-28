import { describe, expect, it } from 'vitest';

import {
  balanceTotalsByCurrency,
  groupByDay,
  loanTotals,
  mainCurrencyFirst,
  orderCurrencies,
  ISO_REGISTRY,
  minorUnits,
  parseEntryId,
  type AccountId,
  type CurrencyCode,
} from '../..';
import { account, standardEntry } from '../../__tests__/standard-entry-fixtures';
import { must } from '../../entries/__tests__/transfer-fixtures';

const [CAD, EUR, USD] = ['CAD', 'EUR', 'USD'] as [CurrencyCode, CurrencyCode, CurrencyCode];
const ORDERS = [
  [USD, CAD, EUR],
  [USD, EUR, CAD],
  [CAD, USD, EUR],
  [CAD, EUR, USD],
  [EUR, USD, CAD],
  [EUR, CAD, USD],
];
const codes = (rows: readonly { currency: CurrencyCode }[] | null | undefined) =>
  rows?.map((r) => r.currency);

describe.each(ORDERS)('currency lists given as %s, %s, %s (plan 5.1 row 9)', (...given) => {
  it('lists balance totals, day nets and Loan totals A to Z', () => {
    const accounts = given.map((currency) =>
      account({ id: currency as string as AccountId, currency }),
    );
    const balances = new Map(accounts.map((a) => [a.id, 1]));
    expect(codes(balanceTotalsByCurrency(accounts, balances))).toEqual([CAD, EUR, USD]);

    const entries = given.map((currency) =>
      standardEntry({
        id: must(parseEntryId(currency)),
        currency,
        amount: must(minorUnits(100)),
      }),
    );
    const [day] = groupByDay(entries, (e) => [e], false);
    expect(codes(day?.nets)).toEqual([CAD, EUR, USD]);

    const loans = given.map((currency) => ({
      direction: 'lent' as const,
      currency,
      remaining: 1,
      nextDue: null,
    }));
    expect(codes(loanTotals(loans))).toEqual([CAD, EUR, USD]);
  });

  it('puts the Main Currency first, and the Account currencies before the rest', () => {
    const rows = given.map((currency) => ({ currency }));
    expect(codes(mainCurrencyFirst(rows, USD))).toEqual([USD, CAD, EUR]);

    const ordered = orderCurrencies(ISO_REGISTRY.all(), given, CAD).map((c) => c.code);
    expect(ordered.slice(0, 3)).toEqual([CAD, EUR, USD]);
  });
});
