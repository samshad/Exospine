import { describe, expect, it } from 'vitest';
import { budgetAmount, budgetCounts, budgetSignedAmount, type Budget, type Entry } from '../..';
import { day, EUR } from '../../__tests__/standard-entry-fixtures';
import { accId, bookId, budget, budgetId, catId, money, standardEntry } from './budget-fixtures';

const counts = (b = budget(), e: Entry = standardEntry(), kind = 'expense' as const) =>
  budgetCounts(b, e, kind, 'realized');

describe('budgetCounts: the rules every Budget shares (stories 38 to 40)', () => {
  it('counts a posted expense Entry in the same currency and Book', () => {
    expect(counts()).toBe(true);
  });
  it('story 38: another currency does not count', () => {
    expect(counts(budget(), standardEntry({ currency: EUR }))).toBe(false);
  });
  it('story 38: another Book does not count', () => {
    expect(counts(budget(), standardEntry({ bookId: bookId('biz') }))).toBe(false);
  });
  it('story 38: a Transfer never counts', () => {
    expect(counts(budget(), standardEntry({ kind: 'transfer' }))).toBe(false);
  });
  it('story 39: an Expense Budget counts expense Categories only, an Income Budget income only', () => {
    const income = standardEntry({ direction: 'inflow' });
    expect(budgetCounts(budget(), income, 'income', 'realized')).toBe(false);
    expect(budgetCounts(budget({ side: 'income' }), income, 'income', 'realized')).toBe(true);
    expect(budgetCounts(budget({ side: 'income' }), standardEntry(), 'expense', 'realized')).toBe(
      false,
    );
  });
  it('story 39: an Entry with no Category counts by its Direction', () => {
    const out = standardEntry({ categoryId: null });
    const inn = standardEntry({ categoryId: null, direction: 'inflow' });
    expect(budgetCounts(budget(), out, null, 'realized')).toBe(true);
    expect(budgetCounts(budget(), inn, null, 'realized')).toBe(false);
    expect(budgetCounts(budget({ side: 'income' }), inn, null, 'realized')).toBe(true);
  });
  it('story 40: policy realized counts posted only; scheduled counts scheduled only', () => {
    const waiting = standardEntry({ status: 'scheduled' });
    const posted = standardEntry();
    expect(budgetCounts(budget(), waiting, 'expense', 'realized')).toBe(false);
    expect(budgetCounts(budget(), waiting, 'expense', 'scheduled')).toBe(true);
    expect(budgetCounts(budget(), posted, 'expense', 'scheduled')).toBe(false);
    expect(
      budgetCounts(budget(), standardEntry({ status: 'skipped' }), 'expense', 'scheduled'),
    ).toBe(false);
  });
});

describe('budgetCounts: opt-ins (story 43)', () => {
  const correction = standardEntry({ kind: 'balance-correction', categoryId: null });
  it('Balance Corrections count only with the switch on', () => {
    expect(budgetCounts(budget(), correction, null, 'realized')).toBe(false);
    expect(
      budgetCounts(budget({ countBalanceCorrections: true }), correction, null, 'realized'),
    ).toBe(true);
  });
  it('a waiting Balance Correction never counts, the switch on; a paid one still does (#714)', () => {
    const on = budget({ countBalanceCorrections: true });
    const waiting = standardEntry({ ...correction, status: 'scheduled' });
    expect(budgetCounts(on, waiting, null, 'scheduled')).toBe(false);
    expect(budgetCounts(on, correction, null, 'realized')).toBe(true);
  });
  it('an Entry with a loanId counts only with "Loan entries" on', () => {
    const loan = standardEntry({ loanId: 'loan1' });
    expect(counts(budget(), loan)).toBe(false);
    expect(counts(budget({ countLoanEntries: true }), loan)).toBe(true);
  });
  it('story 115: a loan payment with a Category counts with the opt-in on or off', () => {
    const payment = standardEntry({ loanId: 'loan1', kind: 'loan-payment' });
    expect(counts(budget(), payment)).toBe(true);
    expect(counts(budget({ countLoanEntries: true }), payment)).toBe(true);
  });
  it('story 115: a loan payment with no Category (a No-account Loan) follows the opt-in', () => {
    const payment = standardEntry({ loanId: 'loan1', kind: 'loan-payment', categoryId: null });
    expect(counts(budget(), payment)).toBe(false);
    expect(counts(budget({ countLoanEntries: true }), payment)).toBe(true);
  });
  it('story 115: Principal and Forgiveness count only with the opt-in', () => {
    for (const kind of ['loan-principal', 'loan-forgiveness'] as const) {
      const row = standardEntry({ loanId: 'loan1', kind });
      expect(counts(budget(), row)).toBe(false);
      expect(counts(budget({ countLoanEntries: true }), row)).toBe(true);
    }
  });
  it('an expense linked to a Goal (a purchase) counts only with countGoalDeposits on (#692)', () => {
    const purchase = standardEntry({ goalId: 'goal1', direction: 'outflow' });
    expect(counts(budget(), purchase)).toBe(false);
    expect(counts(budget({ countGoalDeposits: true }), purchase)).toBe(true);
  });
});

describe('budgetCounts: Automatic and Manual (stories 44 to 47)', () => {
  const food = catId('food');
  const veg = catId('veg');
  const fun = catId('fun');
  const inVeg = standardEntry({ categoryId: food, subcategoryId: veg });

  it('story 44: the include list limits the Categories', () => {
    expect(counts(budget({ includedCategoryIds: [fun] }))).toBe(false);
    expect(counts(budget({ includedCategoryIds: [food] }))).toBe(true);
  });
  it('story 44: the exclude list removes Categories', () => {
    expect(counts(budget({ excludedCategoryIds: [food] }))).toBe(false);
  });
  it('story 44: the account list limits the Accounts', () => {
    expect(counts(budget({ accountIds: [accId('other')] }))).toBe(false);
    expect(counts(budget({ accountIds: [accId('acc1')] }))).toBe(true);
    expect(
      counts(budget({ accountIds: [accId('acc1')] }), standardEntry({ accountId: null })),
    ).toBe(false);
  });
  it('story 47: a main Category in scope brings its Subcategories', () => {
    expect(counts(budget({ includedCategoryIds: [food] }), inVeg)).toBe(true);
    expect(counts(budget({ excludedCategoryIds: [food] }), inVeg)).toBe(false);
  });
  it('story 47: a Subcategory alone in scope counts only its own Entries', () => {
    expect(counts(budget({ includedCategoryIds: [veg] }), inVeg)).toBe(true);
    expect(counts(budget({ includedCategoryIds: [veg] }), standardEntry())).toBe(false);
    expect(counts(budget({ excludedCategoryIds: [veg] }), inVeg)).toBe(false);
    expect(counts(budget({ excludedCategoryIds: [veg] }), standardEntry())).toBe(true);
  });
  it('story 45: a Manual Budget counts only Entries linked to it', () => {
    const manual = budget({ kind: 'manual' });
    expect(counts(manual)).toBe(false);
    expect(counts(manual, standardEntry({ manualBudgetId: manual.id }))).toBe(true);
    expect(counts(manual, standardEntry({ manualBudgetId: 'other' }))).toBe(false);
  });
  it('story 45: an Automatic Budget ignores a Manual link', () => {
    expect(counts(budget(), standardEntry({ manualBudgetId: 'other' }))).toBe(true);
  });
  it('story 46: an Entry that excludes the Budget never counts in it', () => {
    const b = budget();
    expect(counts(b, standardEntry({ excludedBudgetIds: [b.id] }))).toBe(false);
    expect(counts(b, standardEntry({ excludedBudgetIds: [budgetId('else')] }))).toBe(true);
  });
  it('story 46: ignoreExclusion lets the exclusion be undone', () => {
    const b = budget();
    const e = standardEntry({ excludedBudgetIds: [b.id] });
    expect(budgetCounts(b, e, 'expense', 'realized', { ignoreExclusion: true })).toBe(true);
  });
});

describe('budgetSignedAmount (story 41)', () => {
  it('adds an ordinary Entry', () => {
    expect(budgetSignedAmount('expense', standardEntry({ amount: money(500) }))).toBe(500);
    expect(
      budgetSignedAmount('income', standardEntry({ amount: money(500), direction: 'inflow' })),
    ).toBe(500);
  });
  it('subtracts a Refund on either side', () => {
    expect(
      budgetSignedAmount('expense', standardEntry({ amount: money(500), direction: 'inflow' })),
    ).toBe(-500);
    expect(budgetSignedAmount('income', standardEntry({ amount: money(500) }))).toBe(-500);
  });
  it('gives 40.00 spent for 80.00 paid and 40.00 back as a Refund in the same Category (#692)', () => {
    const paid = standardEntry({ amount: money(8000) });
    const back = standardEntry({ amount: money(4000), direction: 'inflow' });
    const spent = [paid, back]
      .filter((e) => budgetCounts(budget(), e, 'expense', 'realized'))
      .reduce((sum, e) => sum + budgetSignedAmount('expense', e), 0);
    expect(spent).toBe(4000);
  });
  it('reads zero as zero, never -0', () => {
    expect(Object.is(budgetSignedAmount('expense', standardEntry({ amount: money(0) })), 0)).toBe(
      true,
    );
  });
});

describe('date is the caller period (story 38)', () => {
  it('does not look at the date; the caller picks the period', () => {
    expect(counts(budget(), standardEntry({ occurredOn: day('2020-01-01') }))).toBe(true);
  });
});

describe('budgetAmount: a loan payment with interest (stories 72, 73)', () => {
  const [interestCat, otherCat] = [catId('bank'), catId('food')];
  type Figures = [string, Partial<Budget>, Partial<Entry>, number, number];
  const figures: Figures[] = [
    ['no Category list', {}, {}, 88000, 4667],
    ['includes the interest Category', { includedCategoryIds: [interestCat] }, {}, 4667, 4667],
    ['includes other Categories only', { includedCategoryIds: [otherCat] }, {}, 0, 0],
    ['excludes the interest Category', { excludedCategoryIds: [interestCat] }, {}, 83333, 0],
    ['Account list without its Account', { accountIds: [accId('other')] }, {}, 0, 0],
    ['Account list, no Account', { accountIds: [accId('a1')] }, { accountId: null }, 0, 0],
    [
      'Manual, linked',
      { kind: 'manual', includedCategoryIds: [] },
      { manualBudgetId: budgetId('bud1') },
      88000,
      4667,
    ],
    ['interest only', {}, { loanInterestAmount: money(88000) }, 88000, 88000],
    ['no interest', {}, { loanInterestAmount: null, categoryId: null }, 88000, 0],
  ];
  const sides = [
    ['borrowed', 'expense', 'outflow'],
    ['lent', 'income', 'inflow'],
  ] as const;

  describe.each(sides)('%s', (_name, side, direction) => {
    it.each(figures)('%s', (_row, over, row, switchOn, switchOff) => {
      const payment = standardEntry({
        accountId: accId('a1'),
        loanId: 'loan1',
        kind: 'loan-payment',
        direction,
        amount: money(88000),
        loanInterestAmount: money(4667),
        categoryId: interestCat,
        ...row,
      });
      const kind = payment.categoryId === null ? null : side;
      for (const [countLoanEntries, expected] of [
        [true, switchOn],
        [false, switchOff],
      ] as const) {
        const b = budget({ side, countLoanEntries, ...over });
        const waiting: Entry = { ...payment, status: 'scheduled' };
        expect(budgetAmount(b, payment, kind, 'realized')).toBe(expected);
        expect(budgetAmount(b, payment, kind, 'scheduled')).toBe(0);
        expect(budgetAmount(b, waiting, kind, 'scheduled')).toBe(expected);
        expect(budgetAmount(b, waiting, kind, 'realized')).toBe(0);
        expect(budgetCounts(b, payment, kind, 'realized')).toBe(expected !== 0);
      }
    });
  });
});
