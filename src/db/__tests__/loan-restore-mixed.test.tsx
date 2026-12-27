import { type CurrencyCode, type LoanId } from '@/domain';
import { act } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { loanRow, loanStatement, testLoan } from '../testing/loan-fixture';
import { LOAN } from './loan-action-setup';
import { lent, openLoanApp, paid } from './undo-loan-setup';

const EUR = 'EUR' as CurrencyCode;
const OTHER = { kind: 'other-currency', loanCurrency: 'EUR', entryCurrency: 'CAD' };

describe('two lend rows that come back together, one in the old currency (#663)', () => {
  /** A Loan in EUR with 500.00 paid; its lend rows of 400.00 EUR and 1,000.00 CAD are deleted. */
  async function twoLendRows() {
    const small = lent('small', 40000, { currency: EUR });
    const large = lent('large', 100000);
    const app = await openLoanApp([small, large, paid('pay', 50000, { currency: EUR })], {
      currency: EUR,
    });
    await app.removeAs('g-start', lent('start', 100000));
    await app.remove(small, large);
    return { app, before: await app.stored() };
  }

  it('both stay on Undo: the old one does not count as lent', async () => {
    const { app, before } = await twoLendRows();
    await expect(app.undo()).rejects.toMatchObject({ refusal: OTHER, items: 2 });
    expect(await app.stored()).toEqual(before);
    // Each row alone is refused for its own reason, whichever one the Undo says.
    const refused = (reason: unknown) => ({
      kind: 'refused',
      check: { kind: 'loan-refused', reason },
    });
    expect(await app.restoreOne('small')).toMatchObject(refused('below-limit'));
    expect(await app.restoreOne('large')).toMatchObject(refused(OTHER));
  });

  it('says first that another Loan of the Undo is in Recently Deleted', async () => {
    const other = 'loan-2' as LoanId;
    const app = await openLoanApp([], { currency: EUR });
    await app.storage.transaction([loanStatement(testLoan({ id: other, name: 'Other' }))]);
    // Deleted first, so it is read last.
    await app.remove(loanRow('beside', other, 'loan-payment', 1000, { direction: 'inflow' }));
    await act(() => app.hooks.current.deleteLoan.mutateAsync({ loanId: other }));
    await app.remove(paid('old', 1000), paid('older', 1000));
    await expect(app.undo()).rejects.toMatchObject({
      refusal: 'loan-in-recently-deleted',
      items: 3,
    });
  });

  it('both stay on a bulk Restore', async () => {
    const { app, before } = await twoLendRows();
    expect(await app.restoreAll()).toEqual({ restored: 0, kept: 2 });
    expect(await app.stored()).toEqual(before);
  });
});

describe('a Loan that changed both currency and side (#663)', () => {
  const BOTH = {
    kind: 'other-currency-and-side',
    loanCurrency: 'EUR',
    entryCurrency: 'CAD',
    loanDirection: 'borrowed',
  };
  const old = paid('old', 20000);

  it.each([
    ['currency', "currency = 'CAD'", { kind: 'other-side', loanDirection: 'borrowed' }],
    ['side', "direction = 'lent'", OTHER],
  ])('with only the %s changed back it names the other one', async (_, set, left) => {
    const app = await openLoanApp([old], { currency: EUR, direction: 'borrowed' });
    await app.remove(old);
    const change = (what: string) =>
      app.storage.transaction([{ sql: `UPDATE loans SET ${what}`, params: [] }]);
    const refused = (reason: unknown) => ({
      kind: 'refused',
      check: { kind: 'loan-refused', reason },
    });
    expect(await app.restoreOne('old')).toMatchObject(refused(BOTH));
    await change(set);
    expect(await app.restoreOne('old')).toMatchObject(refused(left));
    await change("currency = 'CAD', direction = 'lent'");
    expect(await app.restoreOne('old')).toMatchObject({ kind: 'restored' });
    expect(await app.entries()).toEqual(['old', 'start']);
    expect(await app.bin()).toEqual([]);
  });

  it('is said on Undo before a reason of another row', async () => {
    const small = lent('small', 40000, { currency: EUR, direction: 'inflow' });
    const pay = paid('pay', 50000, { currency: EUR, direction: 'outflow' });
    const app = await openLoanApp([small, pay, old], { currency: EUR, direction: 'borrowed' });
    await app.removeAs('g-start', lent('start', 100000));
    await app.remove(small, old);
    await expect(app.undo()).rejects.toMatchObject({ refusal: BOTH, items: 2 });
    expect(await app.restoreOne('small')).toMatchObject({
      check: { kind: 'loan-refused', reason: 'below-limit' },
    });
  });
});

describe('a Loan in EUR that has rows in CAD already (#663)', () => {
  const old = paid('old', 20000);
  const fits = paid('fits', 20000, { currency: EUR });
  const openMixed = () =>
    openLoanApp([lent('eur', 100000, { currency: EUR }), paid('cad', 10000), old, fits], {
      currency: EUR,
    });

  it('keeps a deleted CAD payment in Recently Deleted on Undo', async () => {
    const app = await openMixed();
    await app.remove(old);
    const before = await app.stored();
    await expect(app.undo()).rejects.toMatchObject({ refusal: OTHER, items: 1 });
    expect(await app.stored()).toEqual(before);
    expect(await app.bin()).toEqual(['old']);
  });

  it('comes back whole by "Restore both" with a payment in EUR', async () => {
    const app = await openMixed();
    await app.remove(fits);
    await act(() => app.hooks.current.deleteLoan.mutateAsync({ loanId: LOAN }));
    expect(await app.restoreBoth('loan', 'fits')).toEqual({ kind: 'restored' });
    expect(await app.entries()).toEqual(['cad', 'eur', 'fits', 'old', 'start']);
    expect(await app.bin()).toEqual([]);
  });

  it('stays, with the payment, on "Restore both" with a payment in CAD', async () => {
    const app = await openMixed();
    await app.remove(old);
    await act(() => app.hooks.current.deleteLoan.mutateAsync({ loanId: LOAN }));
    const before = await app.stored();
    expect(await app.restoreBoth('loan', 'old')).toMatchObject({
      kind: 'refused',
      check: { kind: 'loan-refused', reason: OTHER },
    });
    expect(await app.stored()).toEqual(before);
  });
});
