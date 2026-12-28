import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import type { CategoryId, Loan } from '@/domain';

import { type HarnessOptions, LoanEditorHarness } from './loan-editor-harness';
import { account, category, usd } from './loan-fixtures';

import type { LoanForm } from '../model/loan-form';

const LABEL = 'Count interest and fees under';
const A = [account('chq', 'Chequing')];
const C = [category('inc', 'Salary', 'income'), category('exp', 'Fees', 'expense')];
const old = { ...category('old', 'Old fees', 'expense'), isArchived: true };

const seen = (options: HarnessOptions) => {
  const last: { form: LoanForm | null } = { form: null };
  render(
    <LoanEditorHarness
      accounts={A}
      categories={C}
      {...options}
      onData={(data) => {
        last.form = data.form;
      }}
    />,
  );
  return () => last.form?.interestCategoryId;
};
const chip = (name: string) => screen.queryByRole('button', { name });
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));
const radio = (name: string) => userEvent.click(screen.getByRole('radio', { name }));
const chosen = { accountId: 'chq' as never, interestCategoryId: 'exp' as CategoryId };

describe('the interest Category of an Account Loan (#744)', () => {
  it.each([
    ['borrowed' as const, 'Fees', 'Salary', 'exp'],
    ['lent' as const, 'Salary', 'Fees', 'inc'],
  ])('a %s Loan offers %s (story 18)', async (direction, offered, other, id) => {
    const picked = seen({ initial: { direction } });
    expect(screen.getByText(LABEL)).toBeTruthy();
    expect(chip(other)).toBeNull();
    await press(offered);
    expect(picked()).toBe(id);
  });

  it('an archived one stays chosen on its own Loan (story 27)', () => {
    const stored = { startMode: 'account', bookId: 'home' } as Loan;
    seen({
      stored,
      categories: [...C, old],
      initial: { direction: 'borrowed', interestCategoryId: old.id, currency: usd },
    });
    expect(screen.getByRole('button', { name: 'Old fees' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
  });

  it('an archived one is not offered on a new Loan (story 27)', () => {
    seen({ categories: [...C, old], initial: { direction: 'borrowed' } });
    expect(chip('Old fees')).toBeNull();
  });

  it('nothing chosen shows no error, and no Category of the Kind says so (19, 21)', () => {
    const errors: (string | undefined)[] = [];
    render(
      <LoanEditorHarness
        categories={[]}
        initial={{ direction: 'borrowed' }}
        onData={(data) => errors.push(data.errors.category)}
      />,
    );
    expect(
      screen.getByText('There is no category for these payments yet. Add one first.'),
    ).toBeTruthy();
    expect(errors.at(-1)).toBeUndefined();
  });

  it('a change of Lent or Borrowed clears it (story 28)', async () => {
    const picked = seen({ initial: { ...chosen, direction: 'borrowed' } });
    await radio('Lent');
    expect(picked()).toBeNull();
    await radio('Borrowed');
    expect(picked()).toBeNull();
  });

  it('the side already chosen, pressed again, keeps it', async () => {
    const picked = seen({ initial: { ...chosen, direction: 'borrowed' } });
    await radio('Borrowed');
    expect(picked()).toBe('exp');
  });

  it('"not from my accounts" clears it, and going back does not refill it (28)', async () => {
    const picked = seen({ initial: { ...chosen, direction: 'borrowed' } });
    await radio('Straight to a purchase (e.g. store financing)');
    expect(picked()).toBeNull();
    expect(screen.queryByText(LABEL)).toBeNull();
    await radio('Into one of my accounts');
    expect(picked()).toBeNull();
    expect(screen.getByText(LABEL)).toBeTruthy();
  });

  it('Installments and back to Flexible keep it (story 57)', async () => {
    const picked = seen({ initial: { ...chosen, direction: 'borrowed' } });
    await radio('Installments');
    expect(picked()).toBe('exp');
    await radio('Flexible');
    expect(picked()).toBe('exp');
  });

  it('a No-account Loan has no such field (story 3)', () => {
    seen({ initial: { startMode: 'none' } });
    expect(screen.getByText('Count payments under')).toBeTruthy();
    expect(screen.queryByText(LABEL)).toBeNull();
  });
});
