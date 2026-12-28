import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import type { CategoryId, CivilDate, Loan, LoanSums, MinorUnits } from '@/domain';

import { type HarnessOptions, LoanEditorHarness } from './loan-editor-harness';
import { account, category, FORMATTING, TODAY, usd } from './loan-fixtures';

import { formFromLoan, type LoanForm } from '../model/loan-form';

const PAY = 'You pay each time';
const NEEDS = 'This loan has interest or fees, so it needs a category.';

const accountPlan: Partial<Loan> = {
  direction: 'borrowed',
  startMode: 'account',
  countedCategoryId: null,
  principal: 1000000 as MinorUnits,
  planKind: 'installments',
  installmentCount: 12,
  intervalCount: 1,
  intervalUnit: 'monthly',
  firstDueDate: '2027-01-12' as CivilDate,
};

const pay = () => screen.getByLabelText<HTMLInputElement>(PAY);

const C = [category('exp', 'Fees', 'expense')];
const A = [account('chq', 'Chequing')];
const BORROWED: Partial<LoanForm> = {
  name: 'Car',
  direction: 'borrowed',
  accountId: 'chq' as never,
  amountText: '10000',
  planKind: 'installments',
  countText: '12',
};

const seen = (options: HarnessOptions) => {
  const last: { form?: LoanForm; invalid?: boolean } = {};
  render(
    <LoanEditorHarness
      accounts={A}
      categories={C}
      {...options}
      onData={(data) => {
        last.form = data.form;
        last.invalid = data.invalid;
      }}
    />,
  );
  return last;
};
const type = async (text: string) => {
  await userEvent.clear(pay());
  await userEvent.type(pay(), text);
};
const preview = () => screen.queryByTestId('installment-preview');
const radio = (name: string) => userEvent.click(screen.getByRole('radio', { name }));

describe('the field "You pay each time" (#744)', () => {
  it('is "They pay you each time" on a Lent Loan (35)', () => {
    seen({ initial: { ...BORROWED, direction: 'lent' } });
    expect(screen.getByLabelText('They pay you each time')).toBeTruthy();
    expect(screen.queryByLabelText(PAY)).toBeNull();
  });

  it('with no interest Category says "Choose a category" and stops Save (40)', async () => {
    const last = seen({ initial: BORROWED });
    await type('880');
    expect(screen.getByText('Choose a category')).toBeTruthy();
    expect(last.invalid).toBe(true);
  });

  it('asks for the Category with the "needs" text when the saved Loan had one (24)', () => {
    const { stored, sums } = savedSums({ interestCategoryId: 'exp' as CategoryId });
    const last = seen({
      stored,
      sums,
      initial: { ...formOf(stored), interestCategoryId: null },
    });
    expect(screen.getByText(NEEDS)).toBeTruthy();
    expect(last.invalid).toBe(true);
  });

  it('too small: Save is off at once, the text waits until the field is left (41)', async () => {
    const last = seen({ initial: { ...BORROWED, interestCategoryId: 'exp' as CategoryId } });
    const text = 'Each payment must be at least $833.37 USD to pay back the loan.';
    await type('833.36');
    expect(last.invalid).toBe(true);
    expect(screen.queryByText(text)).toBeNull();
    expect(preview()).toBeNull();
    await userEvent.tab();
    expect(screen.getByText(text)).toBeTruthy();
    await type('880');
    expect(screen.queryByText(text)).toBeNull();
    expect(last.invalid).toBe(false);
    expect(preview()).not.toBeNull();
  });

  it.each([
    ['0', 'Enter an amount above zero'],
    ['1+', 'Enter a number, or a sum like 12.50+3.20'],
  ])('"%s" gives today’s amount text and no preview', async (typed, text) => {
    const last = seen({ initial: { ...BORROWED, interestCategoryId: 'exp' as CategoryId } });
    await type(typed);
    await userEvent.tab();
    expect(screen.getByText(text)).toBeTruthy();
    expect(last.invalid).toBe(true);
    expect(preview()).toBeNull();
  });

  it('a saved $880.00 too small for 6 payments says so at once', async () => {
    const { stored, sums } = savedSums({ interestCategoryId: 'exp' as CategoryId });
    const last = seen({ stored, sums, initial: formOf(stored) });
    expect(last.invalid).toBe(false);
    const count = screen.getByLabelText('Number of payments');
    // Typed over the 12, so the field is never left or changed itself.
    await userEvent.type(count, '6', { initialSelectionStart: 0, initialSelectionEnd: 2 });
    expect(
      screen.getByText('Each payment must be at least $1,666.67 USD to pay back the loan.'),
    ).toBeTruthy();
    expect(last.invalid).toBe(true);
  });

  it('a 0 left in the old field does not block an Account Loan', async () => {
    const last = seen({
      initial: {
        ...BORROWED,
        startMode: 'none',
        countedCategoryId: 'exp' as CategoryId,
      },
    });
    const old = screen.getByLabelText('Monthly payment');
    await userEvent.type(old, '0', { initialSelectionStart: 0, initialSelectionEnd: 99 });
    expect(last.invalid).toBe(true);
    await radio('Into one of my accounts');
    await userEvent.click(screen.getByRole('combobox', { name: 'Account' }));
    await userEvent.click(await screen.findByRole('option', { name: 'Chequing · USD' }));
    expect(screen.queryByText('Enter an amount above zero')).toBeNull();
    expect(preview()).not.toBeNull();
    expect(last.invalid).toBe(false);
  });
});

describe('what empties "You pay each time" (#744 stories 28, 57)', () => {
  const filled = {
    ...BORROWED,
    interestCategoryId: 'exp' as CategoryId,
    payEachText: '880',
  };

  it('a change of Lent or Borrowed, not refilled on the way back', async () => {
    const last = seen({ initial: filled });
    await radio('Lent');
    expect(last.form?.payEachText).toBe('');
    await radio('Borrowed');
    expect(pay().value).toBe('');
  });

  it('not the side already chosen', async () => {
    seen({ initial: filled });
    await radio('Borrowed');
    expect(pay().value).toBe('880');
  });

  it('"not from my accounts", not refilled on the way back', async () => {
    const last = seen({ initial: filled });
    await radio('Straight to a purchase (e.g. store financing)');
    expect(last.form?.payEachText).toBe('');
    await radio('Into one of my accounts');
    expect(pay().value).toBe('');
  });

  it('Flexible, which keeps the interest Category', async () => {
    const last = seen({ initial: filled });
    await radio('Flexible');
    expect(last.form?.payEachText).toBe('');
    expect(last.form?.interestCategoryId).toBe('exp');
    await radio('Installments');
    expect(pay().value).toBe('');
  });
});

/** A saved Account Loan that pays $880.00 each time, with no payment made. */
function savedSums(over: Partial<Loan>): { stored: Loan; sums: LoanSums } {
  const stored: Loan = {
    ...(accountPlan as Loan),
    id: 'l1' as Loan['id'],
    name: 'Car',
    currency: usd,
    bookId: 'home' as Loan['bookId'],
    accountId: 'chq' as Loan['accountId'],
    installmentPaymentAmount: 88000 as MinorUnits,
    monthlyPayment: null,
    monthlyPaymentIsManual: false,
    interestCategoryId: null,
    source: null,
    product: null,
    note: null,
    targetDate: null,
    colour: null,
    icon: null,
    emoji: null,
    archivedInstallmentCount: null,
    isPinned: true,
    isArchived: false,
    sortOrder: 0,
    ...over,
  };
  const sums = {
    loan: stored,
    started: stored.principal,
    paid: 0,
    forgiven: 0,
    paymentsMade: 0,
    otherRows: 0,
  };
  return { stored, sums };
}

function formOf(loan: Loan): LoanForm {
  return formFromLoan(loan, TODAY, FORMATTING.findCurrency(usd), FORMATTING.marks);
}
