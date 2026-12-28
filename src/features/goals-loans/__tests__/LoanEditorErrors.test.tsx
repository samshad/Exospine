import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { type HarnessOptions, LoanEditorHarness } from './loan-editor-harness';
import { account, book, BOOK, TODAY, usd } from './loan-fixtures';

import { type LoanFormErrors, loanFormErrors, slotOf } from '../model/loan-editor';
import { newLoanForm } from '../model/loan-form';

describe('Loan editor field errors', () => {
  it('the name error waits for blur', async () => {
    render(<LoanEditorHarness />);
    expect(screen.queryByText('Enter a loan name')).toBeNull();
    await userEvent.click(screen.getByLabelText('Loan name'));
    await userEvent.tab();
    expect(screen.getByText('Enter a loan name')).toBeTruthy();
  });

  it('a custom term under 1 shows at once', async () => {
    render(<LoanEditorHarness initial={{ planKind: 'installments', termChoice: 'custom' }} />);
    await userEvent.type(screen.getByLabelText('Number of months'), '0');
    expect(screen.getByText('Enter 1 or more months')).toBeTruthy();
  });

  it('the payment count error shows once the amount was touched', async () => {
    render(<LoanEditorHarness initial={{ planKind: 'installments' }} />);
    expect(screen.queryByText('Enter the number of payments')).toBeNull();
    await userEvent.click(screen.getByLabelText('Loan amount'));
    await userEvent.tab();
    expect(screen.getByText('Enter the number of payments')).toBeTruthy();
  });

  it('a bad Every shows its hint', async () => {
    render(<LoanEditorHarness initial={{ planKind: 'installments' }} />);
    await userEvent.clear(screen.getByLabelText('Every'));
    expect(screen.getByText('Enter how often a payment is due')).toBeTruthy();
  });

  it('a Target date before the Start date shows its error', async () => {
    render(<LoanEditorHarness initial={{ targetDate: '2026-01-01' as never }} />);
    await userEvent.click(screen.getByRole('button', { name: /more options/i }));
    expect(screen.getByText('The target date is before the start date')).toBeTruthy();
  });

  it.each([
    ['Start date', '2026-01-01'],
    ['First due date', '2027-06-01'],
  ])(
    'a First due date before the Start date stops Save until the %s is right',
    async (field, date) => {
      const text = 'The first due date is before the start date';
      let invalid = false;
      render(
        <LoanEditorHarness
          initial={{
            planKind: 'installments',
            startDate: '2027-03-10' as never,
            firstDueDate: '2027-03-01' as never,
            name: 'Sam',
            amountText: '50',
            countText: '4',
            startMode: 'none',
            countedCategoryId: 'c1' as never,
          }}
          onData={(data) => {
            invalid = data.invalid;
          }}
        />,
      );
      await userEvent.click(screen.getByRole('button', { name: /more options/i }));
      const firstDue = within(screen.getByRole('group', { name: 'First due date' }));
      expect(firstDue.getByRole('alert').textContent).toBe(text);
      expect(invalid).toBe(true);
      const picker = within(screen.getByRole('group', { name: field })).getByLabelText(
        'Pick a date',
      );
      fireEvent.change(picker, { target: { value: date } });
      expect(screen.queryByText(text)).toBeNull();
      expect(invalid).toBe(false);
    },
  );
});

describe('Loan editor start-mode errors from validateLoan', () => {
  const errorsFor = (options: HarnessOptions) => {
    const seen: { errors?: LoanFormErrors } = {};
    render(
      <LoanEditorHarness
        {...options}
        onData={(data) => {
          seen.errors = data.errors;
        }}
      />,
    );
    return seen.errors ?? {};
  };
  const named = { name: 'Sam', amountText: '50' };

  it('an Account in another currency or closed shows the Entry editor account text', () => {
    const eur = account('eur', 'Euro', 'EUR');
    const closed = { ...account('old', 'Old'), isClosed: true };
    const other = errorsFor({ accounts: [eur], initial: { ...named, accountId: eur.id } });
    expect(other.account).toBe('Choose an account');
    cleanup();
    const gone = errorsFor({ accounts: [closed], initial: { ...named, accountId: closed.id } });
    expect(gone.account).toBe('Choose an account');
  });

  it('a No-account Loan with no counted Category asks for one', () => {
    const errors = errorsFor({ initial: { ...named, startMode: 'none' } });
    expect(errors.category).toBe('Choose a category');
    expect(errors.account).toBeUndefined();
    expect(errors.book).toBeUndefined();
  });

  it('an archived Book asks for a book', () => {
    const chq = account('chq', 'Chequing');
    const errors = errorsFor({
      accounts: [chq],
      books: [book(true)],
      initial: { ...named, accountId: chq.id },
    });
    expect(errors.book).toBe('Choose a book');
    expect(errors.account).toBeUndefined();
  });
});

describe('Loan editor Category problems (#744)', () => {
  const form = newLoanForm({ currency: usd, bookId: BOOK, today: TODAY });
  const worded = { 'interest-category-required': 'Choose a category' };

  it.each([
    ['category-required', 'Choose a category'],
    ['interest-category-required', 'Choose a category'],
    ['interest-category-in-use', 'This loan has interest or fees, so it needs a category.'],
  ])('%s shows its text under the Category', (problem, text) => {
    expect(slotOf(problem)).toBe('category');
    expect(loanFormErrors([problem], new Set(), form, null, 0, worded)).toEqual({ category: text });
  });
});
