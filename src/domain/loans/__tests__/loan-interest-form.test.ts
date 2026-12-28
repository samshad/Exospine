// @vitest-environment node
import { describe, expect, it } from 'vitest';

import {
  currencyInfoFor,
  DEFAULT_FORMATTING_SETTINGS,
  DEFAULT_MARKS,
  TOO_LARGE,
  type Category,
  type CategoryId,
  type CategoryKind,
} from '../..';
import { loanInterestView, type LoanInterestInput } from '../loan-interest-form';
import { EUR, USD } from './loan-fixtures';

const category = (id: string, kind: CategoryKind, isArchived = false): Category => ({
  id: id as CategoryId,
  name: id,
  kind,
  parentId: null,
  colour: null,
  icon: null,
  emoji: null,
  sortOrder: 0,
  isArchived,
});

const fees = category('fees', 'expense');
const earned = category('earned', 'income');

const NOTHING = {
  shown: false,
  interest: 0,
  error: null,
  category: null,
  question: null,
  line: null,
  blocked: false,
};

/** A Borrowed Account Loan with $10,000.00 left, paying $880.00, with no interest Category. */
function view(over: Partial<LoanInterestInput> = {}) {
  return loanInterestView({
    loan: { startMode: 'account', direction: 'borrowed', interestCategoryId: null },
    atMost: 1000000,
    amount: 88000,
    interestText: '46.67',
    chosenId: fees.id,
    left: false,
    categories: [fees, earned],
    info: currencyInfoFor(USD),
    marks: DEFAULT_MARKS,
    settings: DEFAULT_FORMATTING_SETTINGS,
    ...over,
  });
}

describe('loanInterestView: the interest typed', () => {
  it('$46.67 of $880.00: $833.33 goes to the loan, under the chosen Category', () => {
    expect(view()).toEqual({
      shown: true,
      interest: 4667,
      error: null,
      category: { kind: 'expense', value: 'fees', error: null },
      question: null,
      line: '$833.33 USD goes to the loan.',
      blocked: false,
    });
  });

  it.each(['', '0'])('"%s" is 0 and asks no Category (story 9)', (interestText) => {
    expect(view({ interestText, chosenId: null, left: true })).toEqual({
      ...NOTHING,
      shown: true,
    });
  });

  it.each([
    ['abc', 'Enter a number, or a sum like 12.50+3.20'],
    ['-5', 'Enter an amount above zero'],
  ])('refuses "%s", and says why once a field was left (story 12)', (interestText, text) => {
    const quiet = view({ interestText });
    expect(quiet).toMatchObject({ interest: null, error: null, line: null, blocked: true });
    expect(quiet.category).toBeNull();
    expect(view({ interestText, left: true })).toMatchObject({
      interest: null,
      error: text,
      line: null,
      blocked: true,
    });
  });

  it('$880.00 of $880.00 gives "$0.00 goes to the loan." (story 10)', () => {
    expect(view({ interestText: '880' })).toMatchObject({
      interest: 88000,
      error: null,
      line: '$0.00 USD goes to the loan.',
      blocked: false,
    });
  });

  it('$900.00 of $880.00 blocks before a field is left and says so after (story 11)', () => {
    expect(view({ interestText: '900' })).toMatchObject({
      error: null,
      line: null,
      blocked: true,
    });
    expect(view({ interestText: '900', left: true })).toMatchObject({
      error: "Interest or fees can't be more than the payment.",
      line: null,
      blocked: true,
    });
  });

  it('with no amount yet there is no line, no question and no comparison', () => {
    expect(view({ amount: null, interestText: '900', atMost: 100, left: true })).toMatchObject({
      interest: 90000,
      error: null,
      question: null,
      line: null,
      blocked: false,
    });
  });
});

describe('loanInterestView: more than is left', () => {
  const question = {
    text: 'Only $320.00 USD left. Is the other $560.00 USD interest or fees?',
    fill: '560.00',
  };

  it.each(['', '100'])(
    'asks about $560.00 when "%s" is typed, without waiting for a field to be left (29, 32)',
    (interestText) => {
      expect(view({ atMost: 32000, interestText })).toMatchObject({
        question,
        line: null,
        blocked: true,
      });
    },
  );

  it('asks nothing once the Loan part fits', () => {
    expect(view({ atMost: 32000, interestText: '560' })).toMatchObject({
      question: null,
      line: '$320.00 USD goes to the loan.',
      blocked: false,
    });
  });

  it.each([0, TOO_LARGE] as const)('asks nothing when what is left is %s (story 13)', (atMost) => {
    expect(view({ atMost, interestText: '' })).toMatchObject({ question: null, blocked: false });
  });
});

describe('loanInterestView: the Category', () => {
  it.each([
    ['borrowed', 'expense', fees.id],
    ['lent', 'income', earned.id],
  ] as const)('a %s Loan asks for an %s Category (story 18)', (direction, kind, chosenId) => {
    const loan = { startMode: 'account', direction, interestCategoryId: null } as const;
    expect(view({ loan, chosenId }).category).toEqual({ kind, value: chosenId, error: null });
  });

  it.each([
    ['nothing is chosen', null, [fees]],
    ['the chosen one is of the other Kind', earned.id, [fees, earned]],
    ['the chosen one is archived', 'old' as CategoryId, [fees, category('old', 'expense', true)]],
  ] as const)('says "Choose a category" when %s', (_, chosenId, categories) => {
    expect(view({ chosenId, categories })).toMatchObject({
      category: { kind: 'expense', value: null, error: 'Choose a category' },
      error: null,
      line: '$833.33 USD goes to the loan.',
      blocked: true,
    });
  });

  it.each([
    ['no Category', []],
    ['only the other Kind', [earned]],
    ['only an archived one', [category('old', 'expense', true)]],
  ] as const)('with %s it says so at once (story 21)', (_, categories) => {
    expect(view({ categories, chosenId: null })).toMatchObject({
      error: 'There is no category for these payments yet. Add one first.',
      category: null,
      line: null,
      blocked: true,
    });
  });

  it('with none of the Kind, a payment without interest is not blocked', () => {
    expect(view({ categories: [], interestText: '' })).toEqual({ ...NOTHING, shown: true });
  });

  it('puts the amount errors before the missing Category', () => {
    expect(view({ categories: [], interestText: 'abc', left: true }).error).toBe(
      'Enter a number, or a sum like 12.50+3.20',
    );
    expect(view({ categories: [], interestText: '900', left: true }).error).toBe(
      "Interest or fees can't be more than the payment.",
    );
  });

  it('asks nothing when the Loan has its own Category, archived too (story 27)', () => {
    const interestCategoryId = 'old' as CategoryId;
    const loan = { startMode: 'account', direction: 'borrowed', interestCategoryId } as const;
    const categories = [category('old', 'expense', true)];
    expect(view({ loan, categories, chosenId: null })).toMatchObject({
      error: null,
      category: null,
      line: '$833.33 USD goes to the loan.',
      blocked: false,
    });
  });

  it('shows nothing on a No-account Loan (story 3)', () => {
    const loan = { startMode: 'none', direction: 'borrowed', interestCategoryId: null } as const;
    expect(view({ loan, atMost: 100, interestText: 'abc', left: true })).toEqual(NOTHING);
  });
});

describe('loanInterestView: currency and number format (story 14)', () => {
  const comma = {
    marks: { decimal: ',', thousands: '.' },
    settings: {
      ...DEFAULT_FORMATTING_SETTINGS,
      customNumberFormat: true,
      thousandsSeparator: '.',
      decimalSeparator: ',',
    },
  };

  it('reads and writes a comma as the decimal mark', () => {
    const on = { ...comma, info: currencyInfoFor(EUR) };
    expect(view({ ...on, interestText: '46,67' })).toMatchObject({
      interest: 4667,
      line: '€833,33 EUR goes to the loan.',
    });
    expect(view({ ...on, interestText: '', atMost: 32000 }).question).toEqual({
      text: 'Only €320,00 EUR left. Is the other €560,00 EUR interest or fees?',
      fill: '560,00',
    });
    expect(view({ ...on, interestText: '900', left: true }).interest).toBe(90000);
  });

  it('writes yen without decimals', () => {
    const info = currencyInfoFor('JPY' as typeof USD);
    expect(view({ info, amount: 880, interestText: '46' })).toMatchObject({
      interest: 46,
      line: '¥834 JPY goes to the loan.',
    });
    expect(view({ info, amount: 880, interestText: '', atMost: 320 }).question).toEqual({
      text: 'Only ¥320 JPY left. Is the other ¥560 JPY interest or fees?',
      fill: '560',
    });
    expect(view({ info, amount: 880, interestText: '46.5', left: true })).toMatchObject({
      interest: null,
      error: "JPY amounts can't have decimals",
    });
  });
});
