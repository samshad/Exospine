/** The loan note in the Entry form (R34, #996). Today is 2 January 2027. */
import type { Statement } from '@/db';
import {
  categorySeed,
  entrySeed,
  loanRow,
  loanStatement,
  testCategory,
  testEntry,
  testLoan,
} from '@/db/testing';
import type { CategoryId, CivilDate, CurrencyCode, EntryId, LoanId } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { choice, entryForm, FULL_PERSON, onToday, openApp } from './helpers/category-picker';
import { pickFound } from './helpers/main-category-only';
import { chooseSchedule, setDate } from './helpers/schedule-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
onToday();

const NOTE_CHOOSE = 'Is this a payment on a loan? Link it, so that it is not entered twice.';
const CHOOSE_BUTTON = 'Choose the loan';
const NOTE_SCHEDULED =
  "If this pays one of your loans, add it on the loan's page instead, so that it is not entered twice.";

const LOAN_ID = 'l-car' as LoanId;
const CAR_LOAN = testLoan({
  id: LOAN_ID,
  name: 'Car loan',
  direction: 'borrowed',
  currency: 'CAD' as CurrencyCode,
});
const PRINCIPAL = loanRow('p1', LOAN_ID, 'loan-principal', 100000);
const PAID = loanRow('pay', LOAN_ID, 'loan-payment', 100000);

const person = (...more: readonly Statement[][]): Statement[] => [...FULL_PERSON, ...more.flat()];
const loanSeed = (
  loan: typeof CAR_LOAN = CAR_LOAN,
  rows: readonly ReturnType<typeof loanRow>[] = [PRINCIPAL],
): Statement[] => [loanStatement(loan), ...entrySeed(rows)];

/** A person with the full list and one open Car loan they pay back in CAD. */
const WITH_LOAN = person(loanSeed());

const SUBCATEGORIES = [
  ['Mortgage payment', 'Mortgage payment, in Housing'],
  ['Car payment', 'Car payment, in Car'],
  ['Student loan payment', 'Student loan payment, in Education'],
  ['Loan payment', 'Loan payment, in Bank, Tax and Legal'],
] as const;

async function openNew(seed: readonly Statement[] = WITH_LOAN) {
  const app = openApp('/entries/new', seed);
  const form = await entryForm();
  return { app, form };
}

async function pickCarPayment(app: ReturnType<typeof openApp>, form: HTMLElement) {
  await pickFound(app.user, form, 'Category', 'car payment', 'Car payment, in Car');
}

describe('R34: the loan note in the Entry form', () => {
  it.each(SUBCATEGORIES)(
    'shows the note and "Choose the loan" for today\'s %s',
    async (sub, match) => {
      const { app, form } = await openNew();
      await pickFound(app.user, form, 'Category', sub.toLowerCase(), match);
      expect(choice(form).chosenSubcategory()).toEqual([sub]);
      expect(within(form).getByText(NOTE_CHOOSE)).toBeVisible();
      expect(within(form).getByRole('button', { name: CHOOSE_BUTTON })).toBeVisible();
    },
  );

  it('shows the note for an Entry dated before today', async () => {
    const { app, form } = await openNew();
    setDate(form, '2026-12-20');
    await pickCarPayment(app, form);
    expect(within(form).getByText(NOTE_CHOOSE)).toBeVisible();
    expect(within(form).getByRole('button', { name: CHOOSE_BUTTON })).toBeVisible();
  });

  it('shows the note for the person\'s own Subcategory "car PAYMENT" (capitals do not matter)', async () => {
    const own = testCategory({
      id: 'cat-own-cars' as CategoryId,
      name: 'My cars',
      kind: 'expense',
      sortOrder: 90,
    });
    const ownSub = testCategory({
      id: 'cat-own-car-payment' as CategoryId,
      name: 'car PAYMENT',
      kind: 'expense',
      parentId: own.id,
      sortOrder: 0,
    });
    const { app, form } = await openNew(person(loanSeed(), categorySeed([own, ownSub])));
    await pickFound(app.user, form, 'Category', 'car payment', 'car PAYMENT, in My cars');
    expect(choice(form).chosenSubcategory()).toEqual(['car PAYMENT']);
    expect(within(form).getByText(NOTE_CHOOSE)).toBeVisible();
  });

  it('puts the focus on the Loan field at "Choose the loan"', async () => {
    const { app, form } = await openNew();
    await pickCarPayment(app, form);
    await app.user.click(within(form).getByRole('button', { name: CHOOSE_BUTTON }));
    expect(within(form).getByRole('combobox', { name: 'Loan' })).toHaveFocus();
  });

  it('hides the note once a Loan is linked', async () => {
    const { app, form } = await openNew();
    await pickCarPayment(app, form);
    expect(within(form).getByText(NOTE_CHOOSE)).toBeVisible();
    await app.user.click(within(form).getByRole('combobox', { name: 'Loan' }));
    await app.user.click(await screen.findByRole('option', { name: 'Car loan' }));
    expect(within(form).getByText('Payment for: Car loan')).toBeVisible();
    expect(within(form).queryByText(NOTE_CHOOSE)).toBeNull();
    expect(within(form).queryByRole('button', { name: CHOOSE_BUTTON })).toBeNull();
  });

  it.each([
    ['another Subcategory of the same Category', 'Parking'],
    ['no Subcategory', null],
  ])(
    'shows no note with %s chosen, and shows it once Car payment is chosen',
    async (_name, sub) => {
      const { app, form } = await openNew();
      if (sub === null) {
        await app.user.click(choice(form).button('Car'));
        expect(choice(form).chosen()).toEqual(['Car']);
      } else {
        await pickFound(app.user, form, 'Category', 'parking', 'Parking, in Car');
        expect(choice(form).chosenSubcategory()).toEqual([sub]);
      }
      expect(within(form).queryByText(NOTE_CHOOSE)).toBeNull();
      expect(within(form).queryByRole('button', { name: CHOOSE_BUTTON })).toBeNull();
      await pickCarPayment(app, form);
      expect(within(form).getByText(NOTE_CHOOSE)).toBeVisible();
    },
  );

  it.each<[string, Statement[]]>([
    ['no Loan at all', person()],
    ['an archived Loan', person(loanSeed(testLoan({ ...CAR_LOAN, isArchived: true })))],
    ['a Loan in USD', person(loanSeed(testLoan({ ...CAR_LOAN, currency: 'USD' as CurrencyCode })))],
    ['a Loan the person lent', person(loanSeed(testLoan({ ...CAR_LOAN, direction: 'lent' })))],
    ['a paid-off Loan', person(loanSeed(CAR_LOAN, [PRINCIPAL, PAID]))],
  ])('shows no note when there is %s', async (_name, seed) => {
    const { app, form } = await openNew(seed);
    await pickCarPayment(app, form);
    expect(choice(form).chosenSubcategory()).toEqual(['Car payment']);
    expect(within(form).queryByText(NOTE_CHOOSE)).toBeNull();
    expect(within(form).queryByRole('button', { name: CHOOSE_BUTTON })).toBeNull();
  });

  it.each(['Upcoming', 'Repeating'])(
    'shows the scheduled note and no "Choose the loan" for %s',
    async (schedule) => {
      const { app, form } = await openNew();
      await pickCarPayment(app, form);
      await chooseSchedule(app.user, form, schedule);
      expect(within(form).getByText(NOTE_SCHEDULED)).toBeVisible();
      expect(within(form).queryByRole('button', { name: CHOOSE_BUTTON })).toBeNull();
    },
  );

  it('shows no note for a scheduled income', async () => {
    const { app, form } = await openNew();
    await app.user.click(within(form).getByRole('tab', { name: 'Income' }));
    await pickFound(app.user, form, 'Category', 'salary', 'Salary');
    await chooseSchedule(app.user, form, 'Upcoming');
    expect(choice(form).chosen()).toEqual(['Salary']);
    expect(within(form).getByRole('radio', { name: 'Upcoming' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(within(form).getByText('This date is in the future.')).toBeVisible();
    expect(within(form).queryByText(NOTE_CHOOSE)).toBeNull();
    expect(within(form).queryByText(NOTE_SCHEDULED)).toBeNull();
    expect(within(form).queryByRole('button', { name: CHOOSE_BUTTON })).toBeNull();
  });

  it.each([
    ['today', false],
    ['scheduled', true],
  ])('shows no note for a %s refund with Car payment chosen', async (_name, scheduled) => {
    const { app, form } = await openNew();
    const refund = within(form).getByRole('switch', { name: 'This is a refund' });
    await app.user.click(refund);
    await pickCarPayment(app, form);
    if (scheduled) await chooseSchedule(app.user, form, 'Upcoming');
    expect(refund).toBeChecked();
    expect(within(form).queryByText(NOTE_CHOOSE)).toBeNull();
    expect(within(form).queryByText(NOTE_SCHEDULED)).toBeNull();
    expect(within(form).queryByRole('button', { name: CHOOSE_BUTTON })).toBeNull();
    await app.user.click(refund);
    expect(within(form).getByText(scheduled ? NOTE_SCHEDULED : NOTE_CHOOSE)).toBeVisible();
  });

  it('saves without a Loan while the note is shown', async () => {
    const { app, form } = await openNew();
    await app.user.type(within(form).getByLabelText('Amount'), '40');
    await pickCarPayment(app, form);
    expect(within(form).getByText(NOTE_CHOOSE)).toBeVisible();
    await app.user.click(within(form).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'New entry' })).toBeNull();
    });
    expect(
      await app.query(
        "SELECT kind, amount, category_id, subcategory_id, loan_id FROM entries WHERE id <> 'p1'",
      ),
    ).toEqual([
      {
        kind: 'standard',
        amount: 4000,
        category_id: 'cat-car',
        subcategory_id: 'cat-car-car-payment',
        loan_id: null,
      },
    ]);
  });

  it('does not make Back ask about unsaved changes', async () => {
    const stored = testEntry({
      id: 'stored' as EntryId,
      title: 'Car payment',
      categoryId: 'cat-car' as CategoryId,
      subcategoryId: 'cat-car-car-payment' as CategoryId,
      occurredOn: '2026-12-20' as CivilDate,
    });
    const app = openApp('/entries/stored', person(loanSeed(), entrySeed([stored])), '/entries');
    const form = await entryForm('Edit entry');
    expect(choice(form).chosen()).toEqual(['Car']);
    expect(choice(form).chosenSubcategory()).toEqual(['Car payment']);
    expect(within(form).getByText(NOTE_CHOOSE)).toBeVisible();
    await app.back();
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Edit entry' })).toBeNull();
    });
    expect(screen.queryByRole('dialog', { name: 'Discard changes?' })).toBeNull();
    expect(app.path()).toBe('/entries');
  });
});
