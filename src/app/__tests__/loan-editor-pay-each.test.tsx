/** "You pay each time" of the Loan editor over the whole app: saves, a retry, Back and Reload. */
import { accountStatement, categorySeed, testAccount, testCategory } from '@/db/testing';
import type { AccountId, CategoryId, CivilDate, Loan, MinorUnits } from '@/domain';
import { act, screen, waitFor } from '@testing-library/react';
import type userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { openKeptApp } from './helpers/kept-app';
import { dialog, openLoanEditor, savedLoan } from './helpers/loan-editor-setup';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const FEES = testCategory({ id: 'cat-fee' as CategoryId, name: 'Bank fees', kind: 'expense' });
const SEED = categorySeed([FEES]);
const PAY = 'You pay each time';

const accountPlan: Partial<Loan> = {
  direction: 'borrowed',
  startMode: 'account',
  accountId: 'acc-main' as Loan['accountId'],
  countedCategoryId: null,
  principal: 1000000 as MinorUnits,
  planKind: 'installments',
  installmentCount: 12,
  intervalCount: 1,
  intervalUnit: 'monthly',
  firstDueDate: '2027-01-12' as CivilDate,
};

const pay = () => screen.getByLabelText<HTMLInputElement>(PAY);
const save = () => screen.getByRole('button', { name: /^Save$/ });

/** The new Borrowed Loan of the example: $10,000.00 from Main over 12 months. */
async function fillExample(user: ReturnType<typeof userEvent.setup>) {
  await dialog('New loan');
  await user.type(await screen.findByLabelText('Loan name'), 'Car');
  await user.type(screen.getByLabelText('Loan amount'), '10000');
  await user.click(screen.getByRole('radio', { name: 'Borrowed' }));
  await user.click(screen.getByRole('combobox', { name: 'Account' }));
  await user.click(await screen.findByRole('option', { name: /^Main/ }));
  await user.click(screen.getByRole('radio', { name: 'Installments' }));
  await user.click(screen.getByRole('button', { name: '12 months' }));
}

const INSTALLMENTS = `SELECT amount, loan_interest_amount AS interest FROM entries
  WHERE kind = 'loan-payment' AND status = 'scheduled' ORDER BY occurred_on`;

describe('New Loan with "You pay each time" (#744)', () => {
  it('previews, then saves 12 rows of $880.00 with $46.67 and $46.63 (34, 37, 38)', async () => {
    const app = await openKeptApp('/plan/loans/new', savedAccount());
    await fillExample(app.user);
    await app.user.type(pay(), '880');
    expect(screen.getByTestId('installment-preview').textContent).toContain(
      '12 installments of $880.00 CAD, Jan 12, 2027 to Dec 12, 2027',
    );
    await app.user.click(screen.getByRole('button', { name: 'Groceries' }));
    await app.user.click(save());
    await screen.findByText('Saved.');
    const rows = await app.query<{ amount: number; interest: number }>(INSTALLMENTS);
    expect(rows.map((row) => row.amount)).toEqual(Array(12).fill(88000));
    expect(rows[0]?.interest).toBe(4667);
    expect(rows[11]?.interest).toBe(4663);
    expect(
      await app.query(
        `SELECT c.name AS category, l.installment_payment_amount AS payEach FROM loans l
          JOIN categories c ON c.id = l.interest_category_id`,
      ),
    ).toEqual([{ category: 'Groceries', payEach: 88000 }]);
  });

  it('left empty, saves today’s even shares (39)', async () => {
    const app = await openKeptApp('/plan/loans/new', savedAccount());
    await fillExample(app.user);
    await app.user.click(save());
    await screen.findByText('Saved.');
    const rows = await app.query<{ amount: number; interest: number | null }>(INSTALLMENTS);
    expect(rows.map((row) => row.amount)).toEqual([...Array<number>(11).fill(83333), 83337]);
    expect(rows.every((row) => row.interest === null)).toBe(true);
  });

  it('a refused save stores nothing; the retry stores all of it once', async () => {
    const app = await openKeptApp('/plan/loans/new', savedAccount());
    await fillExample(app.user);
    await app.user.type(pay(), '880');
    await app.user.click(screen.getByRole('button', { name: 'Groceries' }));
    app.refuse();
    await app.user.click(save());
    await app.settle();
    expect(await app.query('SELECT id FROM loans')).toEqual([]);
    expect(pay().value).toBe('880');
    await app.mend();
    await app.retry();
    await waitFor(async () => {
      expect(await app.query(INSTALLMENTS)).toHaveLength(12);
    });
    expect(
      await app.query(
        `SELECT c.name AS category, l.installment_payment_amount AS payEach FROM loans l
          JOIN categories c ON c.id = l.interest_category_id`,
      ),
    ).toEqual([{ category: 'Groceries', payEach: 88000 }]);
    const rows = await app.query<{ amount: number }>(INSTALLMENTS);
    expect(rows.map((row) => row.amount)).toEqual(Array(12).fill(88000));
  });
});

/** The Account "Main" of the saved Loans, alone. */
function savedAccount() {
  return [accountStatement(testAccount({ id: 'acc-main' as AccountId, name: 'Main' }))];
}

describe('when the too small text shows, in the real editor (#744 story 41)', () => {
  const text = (amount: string) =>
    `Each payment must be at least ${amount} CAD to pay back the loan.`;

  it('waits until the field is left while the person types; Save is off at once', async () => {
    const app = await openKeptApp('/plan/loans/new', savedAccount());
    await fillExample(app.user);
    await app.user.type(pay(), '833.36');
    expect(save()).toBeDisabled();
    expect(screen.queryByText(text('$833.37'))).toBeNull();
    // The Category's text does not wait: only the payment's does.
    expect(screen.getByText('Choose a category')).toBeVisible();
    await app.user.tab();
    expect(screen.getByText(text('$833.37'))).toBeVisible();
    expect(screen.getByText('Choose a category')).toBeVisible();
    expect(save()).toBeDisabled();
  });

  it('shows at once on a saved $880.00 when 12 payments become 6', async () => {
    const { user } = openLoanEditor('/plan/loans/loan-1/edit', [
      ...SEED,
      ...savedLoan({
        ...accountPlan,
        installmentPaymentAmount: 88000 as MinorUnits,
        interestCategoryId: FEES.id,
      }),
    ]);
    await dialog('Edit loan');
    await screen.findByDisplayValue('Loan to Sam');
    await user.type(screen.getByLabelText('Number of payments'), '6', {
      initialSelectionStart: 0,
      initialSelectionEnd: 2,
    });
    expect(screen.getByText(text('$1,666.67'))).toBeVisible();
    expect(save()).toBeDisabled();
  });
});

describe('A saved Account Loan (#744)', () => {
  it('keeps a typed $900.00 of the old field, stored and nowhere on screen (36)', async () => {
    const { user, loans } = openLoanEditor('/plan/loans/loan-1/edit', [
      ...savedLoan({
        ...accountPlan,
        monthlyPayment: 90000 as MinorUnits,
        monthlyPaymentIsManual: true,
      }),
    ]);
    await dialog('Edit loan');
    const name = await screen.findByDisplayValue('Loan to Sam');
    expect(pay().value).toBe('');
    expect(screen.queryByDisplayValue(/900/)).toBeNull();
    expect(screen.getByRole('dialog').textContent).not.toContain('900');
    await user.type(name, ' 2');
    await user.click(save());
    await screen.findByText('Saved.');
    await waitFor(async () => {
      expect((await loans())[0]).toMatchObject({
        name: 'Loan to Sam 2',
        monthly_payment: 90000,
        monthly_payment_is_manual: 1,
      });
    });
  });

  it('opens with $880.00 in the field', async () => {
    openLoanEditor('/plan/loans/loan-1/edit', [
      ...SEED,
      ...savedLoan({
        ...accountPlan,
        installmentPaymentAmount: 88000 as MinorUnits,
        interestCategoryId: FEES.id,
      }),
    ]);
    await dialog('Edit loan');
    await screen.findByDisplayValue('Loan to Sam');
    expect(pay().value).toBe('880.00');
  });
});

describe('Back and Reload (as the name field does today)', () => {
  const open = () =>
    openLoanEditor('/plan/loans/loan-1/edit', [...SEED, ...savedLoan(accountPlan)]);
  const reloadAsks = () => {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };

  it.each([
    ['nothing', null],
    ['Loan name', 'Loan name'],
    [PAY, PAY],
  ])('after typing in %s', async (_, label) => {
    const { user, router } = open();
    await dialog('Edit loan');
    await screen.findByDisplayValue('Loan to Sam');
    if (label !== null) await user.type(screen.getByLabelText(label), '9');
    // The app has no unload guard for an editor: a Reload is never held.
    expect(reloadAsks()).toBe(false);
    await act(async () => {
      await router.navigate(-1);
    });
    if (label === null) {
      await waitFor(() => {
        expect(screen.queryByRole('dialog', { name: 'Edit loan' })).toBeNull();
      });
      expect(router.state.location.pathname).toBe('/plan/loans');
    } else {
      expect(await screen.findByText('You have unsaved changes in this loan.')).toBeVisible();
      expect(router.state.location.pathname).toBe('/plan/loans/loan-1/edit');
    }
  });
});
