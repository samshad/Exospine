/** A stored Loan tax and a new currency: what the form shows is what is stored (#710). */
import type { Statement } from '@/db';
import { accountStatement, testAccount } from '@/db/testing';
import type { AccountId, CurrencyCode, MinorUnits } from '@/domain';
import { fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BOOKS_SEED, openLoanTax, SEED, storedTax, till } from './helpers/loan-tax-app';
import { INCOME, savedLoan } from './helpers/loan-editor-setup';
import { startClock } from './helpers/schedule-app';
import { SHOP } from './helpers/tax-entry-seed';
import { taxFiling } from './helpers/tax-filing-seed';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

/** Open Accounts in these give the form its currency pills. */
const PILLS: readonly Statement[] = (['CAD', 'JPY'] as const).map((code) =>
  accountStatement(
    testAccount({
      id: `acc-${code}` as AccountId,
      name: code,
      currency: code as CurrencyCode,
    }),
  ),
);
/** "Till" of 1,150 yen. */
const YEN = savedLoan({
  name: 'Till',
  direction: 'borrowed',
  bookId: SHOP.id,
  currency: 'JPY' as CurrencyCode,
  principal: 1150 as MinorUnits,
  countedCategoryId: INCOME.id,
});
const AT_RATE: Statement = {
  sql: `UPDATE entries SET tax_amount = 150, tax_rate = 15000, tax_label = 'HST',
    tax_is_manual = 0 WHERE kind = 'loan-principal'`,
  params: [],
};
const IN_Q3: Statement = { sql: "UPDATE entries SET occurred_on = '2026-08-10'", params: [] };
const ASKED = 'Change a filed return?';

const open = (...seed: Statement[]) => openLoanTax([...SEED, ...PILLS, ...seed]);
type App = Awaited<ReturnType<typeof open>>;
const amountField = (app: App) => app.editor().getByLabelText<HTMLInputElement>('Loan amount');
const setAmount = async (app: App, text: string) => {
  fireEvent.change(amountField(app), { target: { value: text } });
  await app.settle();
};

describe('a stored tax and a new currency', () => {
  it('stores the typed tax the form shows, JPY to CAD', async () => {
    const app = await open(...YEN, storedTax(150));
    await app.press('CAD', 'radio');
    expect(amountField(app).value).toBe('1150');
    expect(app.taxField('Tax Amount').value).toBe('150');
    await app.save();
    expect(await app.start()).toMatchObject({
      currency: 'CAD',
      amount: 115000,
      tax_amount: 15000,
    });
  });

  it('stores the tax at a rate the form shows, JPY to CAD', async () => {
    const app = await open(...YEN, AT_RATE);
    await app.press('CAD', 'radio');
    await app.save();
    expect(await app.start()).toMatchObject({
      currency: 'CAD',
      amount: 115000,
      tax_label: 'HST',
      tax_amount: 15000,
    });
  });

  // "150.00" is no yen amount. The amount "115000" is the same minor amount as before.
  it.each(['1150', '115000'])(
    'says why it does not save a typed tax that yen cannot read, CAD to JPY %s',
    async (amount) => {
      const app = await open(...till('CAD'), storedTax(15000));
      await app.press('JPY', 'radio');
      await setAmount(app, amount);
      expect(app.taxField('Tax Amount').value).toBe('150.00');
      expect(app.editor().getByText("JPY amounts can't have decimals")).toBeTruthy();
      await app.save();
      expect(await app.start()).toMatchObject({ currency: 'CAD', tax_amount: 15000 });
      await app.type('Tax Amount', '150');
      await app.save();
      expect(await app.start()).toMatchObject({ currency: 'JPY', tax_amount: 150 });
    },
  );

  it('shows the tax it saves where Tax is off', async () => {
    const app = await openLoanTax([...BOOKS_SEED, ...PILLS, ...YEN, storedTax(150)]);
    await app.press('CAD', 'radio');
    expect(app.taxField('Tax Amount').value).toBe('150');
    await app.save();
    expect(await app.start()).toMatchObject({ currency: 'CAD', tax_amount: 15000 });
  });

  it('judges it where the minor amount is the same', async () => {
    // 115,000 yen and 1,150.00 dollars are both 115000 minor units.
    const app = await open(...till('JPY'), storedTax(500));
    await app.press('CAD', 'radio');
    await setAmount(app, '1150.00');
    expect(app.taxField('Tax Amount').value).toBe('500');
    await app.save();
    expect(await app.start()).toMatchObject({
      currency: 'CAD',
      amount: 115000,
      tax_amount: 50000,
    });
  });

  it.each([
    ['at a rate', { ...AT_RATE, sql: AT_RATE.sql.replace('= 150,', '= 15000,') }, null, 15000],
    ['typed', storedTax(500), '5.00', 500],
  ])(
    'asks about a filed return where the minor tax is the same, %s',
    async (_, tax, typed, minor) => {
      const app = await open(...till('JPY'), tax, IN_Q3, taxFiling('q3'));
      await app.press('CAD', 'radio');
      await setAmount(app, '1150.00');
      if (typed !== null) await app.type('Tax Amount', typed);
      await app.save();
      const asked = await screen.findByRole('dialog', { name: ASKED });
      expect(await app.start()).toMatchObject({ currency: 'JPY', tax_amount: minor });
      await app.user.click(within(asked).getByRole('button', { name: 'Save anyway' }));
      await app.settle();
      expect(await app.start()).toMatchObject({ currency: 'CAD', tax_amount: minor });
    },
  );

  it('asks nothing for a currency pressed and pressed back, and saves the new name', async () => {
    const app = await open(...till('JPY'), storedTax(500), IN_Q3, taxFiling('q3'));
    await app.press('CAD', 'radio');
    await app.press('JPY', 'radio');
    await app.type('Loan name', 'Register');
    await app.save();
    expect(screen.queryByRole('dialog', { name: ASKED })).toBeNull();
    expect(await app.query('SELECT name FROM loans')).toEqual([{ name: 'Register' }]);
    expect(await app.start()).toMatchObject({ currency: 'JPY', tax_amount: 500 });
  });

  it('asks nothing for a new currency on a Loan with no tax', async () => {
    const app = await open(...till('JPY'), IN_Q3, taxFiling('q3'));
    await app.press('CAD', 'radio');
    await app.save();
    expect(screen.queryByRole('dialog', { name: ASKED })).toBeNull();
    expect(await app.start()).toMatchObject({ currency: 'CAD', tax_amount: null });
  });

  it('sends no tax with a rename, the currency kept', async () => {
    const app = await open(...YEN, storedTax(150));
    await app.type('Loan name', 'Register');
    await app.meanwhile([
      { sql: 'UPDATE entries SET tax_amount = 70, updated_at = updated_at + 1', params: [] },
    ]);
    await app.save();
    expect(await app.start()).toMatchObject({ currency: 'JPY', tax_amount: 70 });
  });
});
