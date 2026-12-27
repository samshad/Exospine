/** "Paid for this filing" in every currency, whatever the filing's own (#706). */
import type { AccountId, CurrencyCode, Entry, EntryId, MinorUnits } from '@/domain';
import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { upsertCustomCurrencyStatement } from '../repositories/custom-currency-repository';
import { accountStatement } from '../testing/account-fixture';
import { binAccount, writeBin } from '../testing/bin-fixture';
import { wrapperFor } from '../testing/query-wrapper';
import { useTaxPaid } from '../tax';
import { FILING, openTax, paid, pay, payment } from './tax-back-setup';

const gold = {
  id: 'gold',
  code: 'XAU' as CurrencyCode,
  name: 'Gold',
  symbol: 'Au',
  exponent: 4,
};

/** A payment (or refund) of `amount` minor units on an Account of its own in `currency`. */
const inCurrency = (
  id: string,
  currency: string,
  amount: number,
  direction: Entry['direction'] = 'outflow',
) =>
  payment({
    id: id as EntryId,
    accountId: currency as AccountId,
    currency: currency as CurrencyCode,
    amount: amount as MinorUnits,
    direction,
    equivalentAmount: null,
    equivalentCurrency: null,
  });

describe('paid for a filing', () => {
  it('adds each currency by itself, in its own minor units', async () => {
    const { database } = await openTax();
    // JPY has no decimals, KWD has three, XAU is the person's own with four.
    await writeBin(database, [
      upsertCustomCurrencyStatement(gold, payment().updatedAt),
      ...['JPY', 'KWD', 'XAU'].map((code) =>
        accountStatement({ ...binAccount(code), currency: code as CurrencyCode }),
      ),
    ]);
    await pay(database);
    await pay(database, inCurrency('yen', 'JPY', 1500));
    await pay(database, inCurrency('dinar', 'KWD', 12345));
    await pay(database, inCurrency('dinar-back', 'KWD', 45, 'inflow'));
    await pay(database, inCurrency('gold-back', 'XAU', 25000, 'inflow'));

    const expected = [
      { currency: 'CAD', paid: 12000 },
      { currency: 'JPY', paid: 1500 },
      { currency: 'KWD', paid: 12300 },
      { currency: 'XAU', paid: -25000 },
    ];
    expect(await paid(database)).toEqual(expected);
    const { result } = renderHook(() => useTaxPaid(), { wrapper: wrapperFor(database) });
    await waitFor(() => {
      expect(result.current.data?.get(FILING)).toEqual(expected);
    });
  });
});
