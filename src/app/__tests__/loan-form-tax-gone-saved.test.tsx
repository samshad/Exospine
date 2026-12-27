/** A Loan an older app moved to a choice that takes no tax, with the tax left on its row (#710). */
import { HOME_BOOK_ID, type Loan, type MinorUnits } from '@/domain';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { INCOME, MAIN, savedLoan } from './helpers/loan-editor-setup';
import { openLoanTax, SEED, storedTax } from './helpers/loan-tax-app';
import { startClock } from './helpers/schedule-app';
import { SHOP } from './helpers/tax-entry-seed';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const open = (over: Partial<Loan>) =>
  openLoanTax([
    ...SEED,
    ...savedLoan({
      name: 'Till',
      direction: 'borrowed',
      bookId: SHOP.id,
      currency: MAIN.currency,
      principal: 115000 as MinorUnits,
      countedCategoryId: INCOME.id,
      ...over,
    }),
    storedTax(15000),
  ]);
type App = Awaited<ReturnType<typeof open>>;

/** The one line there is, right under the control of `role` named `name`. */
const under = (app: App, role: 'radio' | 'combobox', name: string | RegExp) => {
  const line = app.editor().getByText(/will be removed/);
  expect(line.textContent).toBe(
    'The tax of $150.00 CAD will be removed when you save. The loan amount stays the same.',
  );
  const control = app.editor().getByRole(role, { name });
  expect(line.previousElementSibling?.contains(control)).toBe(true);
};

const ACCOUNT: Partial<Loan> = {
  startMode: 'account',
  accountId: MAIN.id,
  countedCategoryId: null,
};

describe('a saved Loan that takes no tax but holds one', () => {
  it.each([
    ['a Home Book', { bookId: HOME_BOOK_ID }, 'combobox', /Book/],
    ['Lent', { direction: 'lent' }, 'radio', 'Lent'],
    ['an account', ACCOUNT, 'radio', 'Into one of my accounts'],
  ] as const)('says from the opening that a rename removes it: %s', async (_, over, role, name) => {
    const app = await open(over);
    under(app, role, name);
    await app.type('Loan name', 'Till two');
    under(app, role, name);
    await app.save();
    expect(await app.start()).toMatchObject({ tax_amount: null, amount: 115000 });
  });

  it('says it once, under the first of two, then under the last one pressed', async () => {
    const app = await open({ direction: 'lent', bookId: HOME_BOOK_ID });
    under(app, 'radio', 'Lent');
    await app.press('Borrowed', 'radio');
    under(app, 'combobox', /Book/);
    await app.press('Lent', 'radio');
    under(app, 'radio', 'Lent');
    await app.press('Borrowed', 'radio');
    await app.pickBook(/Shop/);
    expect(app.editor().queryByText(/will be removed/)).toBeNull();
    expect(app.taxField('Tax Amount').value).toBe('150.00');
  });
});
