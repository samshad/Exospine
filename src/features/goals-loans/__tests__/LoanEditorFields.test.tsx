import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import type { CurrencyCode, Loan, LoanId } from '@/domain';

import { LoanEditorHarness } from './loan-editor-harness';
import { account, book, category, FORMATTING, usd } from './loan-fixtures';

import { buildLoan } from '../model/loan-editor';
import type { LoanForm } from '../model/loan-form';

const A = [account('chq', 'Chequing'), account('eur', 'Euro', 'EUR')];
const C = [category('inc', 'Salary', 'income'), category('exp', 'Groceries', 'expense')];

describe('Loan editor fields', () => {
  it('asks the start question by direction and swaps the answers', async () => {
    render(<LoanEditorHarness accounts={A} />);
    expect(screen.getByRole('radiogroup', { name: 'Where did the money come from?' })).toBeTruthy();
    await userEvent.click(screen.getByRole('radio', { name: 'Borrowed' }));
    expect(screen.getByRole('radiogroup', { name: 'Where did the money go?' })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Into one of my accounts' })).toBeTruthy();
  });

  it('offers every open account, picking one sets the currency; a note when there are none', async () => {
    let currency: string | null = null;
    const accounts = [...A, { ...account('old', 'Old'), isClosed: true }];
    const { unmount } = render(
      <LoanEditorHarness
        accounts={accounts}
        currencies={[usd, 'EUR' as CurrencyCode]}
        onData={(data) => {
          currency = data.form.currency;
        }}
      />,
    );
    expect(screen.queryByRole('radiogroup', { name: 'Currency' })).toBeNull();
    await userEvent.click(screen.getByRole('combobox', { name: 'Account' }));
    expect(screen.queryByRole('option', { name: 'Old · USD' })).toBeNull();
    await userEvent.click(await screen.findByRole('option', { name: 'Euro · EUR' }));
    expect(currency).toBe('EUR');
    unmount();
    render(<LoanEditorHarness accounts={[{ ...account('old', 'Old'), isClosed: true }]} />);
    expect(screen.getByText('Add an account to put the money into one.')).toBeTruthy();
  });

  it('a No-account Loan picks its currency with pills', async () => {
    render(
      <LoanEditorHarness
        initial={{ startMode: 'none' }}
        currencies={[usd, 'EUR' as CurrencyCode]}
      />,
    );
    await userEvent.click(screen.getByRole('radio', { name: 'EUR' }));
    expect(screen.getByRole('radio', { name: 'EUR' }).getAttribute('aria-checked')).toBe('true');
  });

  it('a No-account Loan shows the counted Category by direction', () => {
    render(<LoanEditorHarness accounts={A} categories={C} initial={{ startMode: 'none' }} />);
    expect(screen.getByText('Count payments under')).toBeTruthy();
    expect(screen.getByText('These payments count as Income.')).toBeTruthy();
    expect(screen.getByText('Choose a category')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Salary' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Groceries' })).toBeNull();
  });

  it('switching Lent or Borrowed drops the counted Category of the other kind', async () => {
    let picked: string | null = 'set';
    render(
      <LoanEditorHarness
        categories={C}
        initial={{ startMode: 'none' }}
        onData={(data) => {
          picked = data.form.countedCategoryId;
        }}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Salary' }));
    expect(picked).toBe('inc');
    await userEvent.click(screen.getByRole('radio', { name: 'Borrowed' }));
    expect(picked).toBeNull();
  });

  it('says so when a No-account Loan has no category yet', () => {
    render(<LoanEditorHarness initial={{ startMode: 'none' }} categories={[]} />);
    expect(
      screen.getByText('There is no category for these payments yet. Add one first.'),
    ).toBeTruthy();
  });

  it('Installments show the preview and Term sets the count', async () => {
    render(
      <LoanEditorHarness
        accounts={A}
        initial={{ amountText: '1200', name: 'Bike', direction: 'borrowed', startMode: 'none' }}
      />,
    );
    await userEvent.click(screen.getByRole('radio', { name: 'Installments' }));
    await userEvent.click(screen.getByRole('button', { name: '12 months' }));
    expect(screen.getByLabelText<HTMLInputElement>('Number of payments').value).toBe('12');
    expect(screen.getByTestId('installment-preview').textContent).toContain(
      '12 installments of $100.00',
    );
    expect(screen.getByLabelText<HTMLInputElement>('Monthly payment').value).toBe('100.00');
  });

  it('typing the number of payments drops the Term that set it', async () => {
    render(
      <LoanEditorHarness
        accounts={A}
        initial={{ amountText: '1200', planKind: 'installments', direction: 'borrowed' }}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: '12 months' }));
    const count = screen.getByLabelText<HTMLInputElement>('Number of payments');
    await userEvent.clear(count);
    await userEvent.type(count, '10');
    expect(screen.getByLabelText<HTMLInputElement>('Number of payments').value).toBe('10');
    expect(screen.getByRole('button', { name: '12 months' }).getAttribute('aria-pressed')).toBe(
      'false',
    );
  });

  it('a typed payment offers Recalculate, which restores the split', async () => {
    render(
      <LoanEditorHarness
        accounts={A}
        initial={{
          amountText: '1200',
          planKind: 'installments',
          countText: '12',
          direction: 'borrowed',
          startMode: 'none',
        }}
      />,
    );
    const pay = screen.getByLabelText<HTMLInputElement>('Monthly payment');
    await userEvent.clear(pay);
    await userEvent.type(pay, '90');
    // Typed over the whole share, as a person who selects it first.
    await userEvent.type(pay, '90', { initialSelectionStart: 0, initialSelectionEnd: 99 });
    expect(
      screen.getByText('Each installment is $100.00 USD, set by the number of payments.'),
    ).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Recalculate' }));
    expect(screen.getByLabelText<HTMLInputElement>('Monthly payment').value).toBe('100.00');
  });

  it('a Lent plan calls the payment expected; a non-monthly unit drops "monthly"', async () => {
    render(
      <LoanEditorHarness
        initial={{ planKind: 'installments', direction: 'lent', startMode: 'none' }}
      />,
    );
    expect(screen.getByLabelText('Expected monthly payment')).toBeTruthy();
    await userEvent.click(screen.getByRole('radio', { name: 'Weeks' }));
    expect(screen.getByLabelText('Expected payment each time')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '12 months' })).toBeNull();
  });

  it.each([
    ['account' as const, 'You pay each time', 'Monthly payment'],
    ['none' as const, 'Monthly payment', 'You pay each time'],
  ])('an Installments plan with start mode %s has the field %s alone', (startMode, has, not) => {
    render(
      <LoanEditorHarness
        accounts={A}
        initial={{ startMode, planKind: 'installments', direction: 'borrowed' }}
      />,
    );
    expect(screen.getByLabelText(has)).toBeTruthy();
    expect(screen.queryByLabelText(not)).toBeNull();
  });

  it('a Loan with payments locks the start mode and says why', () => {
    const stored = { startMode: 'account', bookId: 'home' } as Loan;
    render(
      <LoanEditorHarness
        accounts={A}
        stored={stored}
        hasPayments
        initial={{ accountId: 'chq' as never }}
      />,
    );
    expect(screen.getByText(/are fixed once a loan has payments/)).toBeTruthy();
    expect(screen.getByText('This loan has payments, so it stays in this account.')).toBeTruthy();
    expect(screen.getByTestId('loan-account-readonly').textContent).toBe('Chequing · USD');
    expect(screen.queryByRole('combobox', { name: 'Account' })).toBeNull();
    const group = screen.getByRole('radiogroup', { name: 'Lent or borrowed' });
    for (const radio of within(group).getAllByRole('radio')) {
      expect((radio as HTMLButtonElement).disabled).toBe(true);
    }
  });

  it('a locked Loan with no account on file offers only open accounts in its currency', async () => {
    const stored = { startMode: 'account', bookId: 'home' } as Loan;
    const accounts = [...A, { ...account('old', 'Old'), isClosed: true }];
    render(
      <LoanEditorHarness
        accounts={accounts}
        stored={stored}
        hasPayments
        initial={{ accountId: 'gone' as never, currency: usd }}
      />,
    );
    await userEvent.click(screen.getByRole('combobox', { name: 'Account' }));
    expect(await screen.findByRole('option', { name: 'Chequing · USD' })).toBeTruthy();
    expect(screen.queryByRole('option', { name: 'Euro · EUR' })).toBeNull();
    expect(screen.queryByRole('option', { name: 'Old · USD' })).toBeNull();
  });

  it('a Target date can be cleared back to no target', async () => {
    const seen: { form?: LoanForm } = {};
    render(
      <LoanEditorHarness
        initial={{ targetDate: '2027-06-01' as never }}
        onData={(data) => {
          seen.form = data.form;
        }}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: /more options/i }));
    await userEvent.clear(screen.getByLabelText('Target date'));
    const form = seen.form;
    if (form === undefined) throw new Error('no form');
    expect(form.targetDate).toBeNull();
    const saved = buildLoan(form, {
      stored: null,
      newId: 'new' as LoanId,
      info: FORMATTING.findCurrency(usd),
      marks: FORMATTING.marks,
      settings: FORMATTING.settings,
      accounts: [],
      books: [book()],
    });
    expect(saved.loan?.targetDate).toBeNull();
  });

  it('a saved account Loan shows the amount in an editable field with its note', () => {
    const stored = { startMode: 'account', bookId: 'home' } as Loan;
    render(<LoanEditorHarness stored={stored} initial={{ amountText: '50.00' }} />);
    const amount = screen.getByLabelText<HTMLInputElement>('Loan amount');
    expect(amount.value).toBe('50.00');
    expect(amount.disabled).toBe(false);
    expect(amount.readOnly).toBe(false);
    expect(screen.getByText('To borrow or lend more, use the loan page.')).toBeTruthy();
  });

  it('suggestion pills fill Source', async () => {
    render(<LoanEditorHarness suggestions={{ source: ['Sam', 'Bank'], product: [] }} />);
    await userEvent.click(screen.getByRole('button', { name: 'Sam' }));
    expect(screen.getByLabelText<HTMLInputElement>('Source').value).toBe('Sam');
  });
});
