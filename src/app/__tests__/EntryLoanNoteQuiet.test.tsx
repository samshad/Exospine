/** Where the Entry form shows no loan note (R34, #996). Today is 2 January 2027. */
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
import { chooseSchedule } from './helpers/schedule-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
onToday();

const NOTE_CHOOSE = 'Is this a payment on a loan? Link it, so that it is not entered twice.';
const CHOOSE_BUTTON = 'Choose the loan';
const NOTE_SCHEDULED =
  "If this pays one of your loans, add it on the loan's page instead, so that it is not entered twice.";

const LOAN_ID = 'l-car' as LoanId;
/** A person with the full list and one open Car loan they pay back in CAD. */
const WITH_LOAN: readonly Statement[] = [
  ...FULL_PERSON,
  loanStatement(
    testLoan({
      id: LOAN_ID,
      name: 'Car loan',
      direction: 'borrowed',
      currency: 'CAD' as CurrencyCode,
      countedCategoryId: 'cat-car' as CategoryId,
    }),
  ),
  ...entrySeed([loanRow('p1', LOAN_ID, 'loan-principal', 100000)]),
];

const expectNoNote = (form: HTMLElement) => {
  expect(within(form).queryByText(NOTE_CHOOSE)).toBeNull();
  expect(within(form).queryByText(NOTE_SCHEDULED)).toBeNull();
  expect(within(form).queryByRole('button', { name: CHOOSE_BUTTON })).toBeNull();
};

describe('R34: no loan note in the Entry form', () => {
  it('shows no note for a scheduled income in an own Subcategory "Loan payment"', async () => {
    const own = testCategory({
      id: 'cat-own-money' as CategoryId,
      name: 'My money',
      kind: 'income',
      sortOrder: 90,
    });
    const ownSub = testCategory({
      id: 'cat-own-loan-payment' as CategoryId,
      name: 'Loan payment',
      kind: 'income',
      parentId: own.id,
      sortOrder: 0,
    });
    const app = openApp('/entries/new', [...WITH_LOAN, ...categorySeed([own, ownSub])]);
    const form = await entryForm();
    await app.user.click(within(form).getByRole('tab', { name: 'Income' }));
    await pickFound(app.user, form, 'Category', 'loan payment', 'Loan payment, in My money');
    await chooseSchedule(app.user, form, 'Upcoming');
    expect(choice(form).chosenSubcategory()).toEqual(['Loan payment']);
    expect(within(form).getByText('This date is in the future.')).toBeVisible();
    expectNoNote(form);
  });

  it.each([
    ['today', false],
    ['scheduled', true],
  ])('shows no note for a %s refund with Car payment chosen', async (_name, scheduled) => {
    const app = openApp('/entries/new', WITH_LOAN);
    const form = await entryForm();
    const refund = within(form).getByRole('switch', { name: 'This is a refund' });
    await app.user.click(refund);
    await pickFound(app.user, form, 'Category', 'car payment', 'Car payment, in Car');
    if (scheduled) await chooseSchedule(app.user, form, 'Upcoming');
    expect(refund).toBeChecked();
    expectNoNote(form);
    await app.user.click(refund);
    expect(within(form).getByText(scheduled ? NOTE_SCHEDULED : NOTE_CHOOSE)).toBeVisible();
  });

  it('shows no note for a scheduled Entry that is already paid', async () => {
    const paid = testEntry({
      id: 'stored' as EntryId,
      title: 'Car payment',
      categoryId: 'cat-car' as CategoryId,
      subcategoryId: 'cat-car-car-payment' as CategoryId,
      occurredOn: '2026-12-20' as CivilDate,
      status: 'posted',
      scheduleKind: 'upcoming',
      dueOn: '2026-12-20' as CivilDate,
    });
    const waiting = testEntry({
      ...paid,
      id: 'waiting' as EntryId,
      status: 'scheduled',
      occurredOn: '2027-01-20' as CivilDate,
      dueOn: '2027-01-20' as CivilDate,
    });
    const seed = [...WITH_LOAN, ...entrySeed([paid, waiting])];
    const app = openApp('/entries/waiting', seed, '/entries');
    // The note of the waiting one shows that the Loan list is read before the paid one opens.
    expect(await within(await entryForm('Edit entry')).findByText(NOTE_SCHEDULED)).toBeVisible();
    await app.back();
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Edit entry' })).toBeNull();
    });
    await app.go('/entries/stored');
    const form = await entryForm('Edit entry');
    expect(choice(form).chosenSubcategory()).toEqual(['Car payment']);
    expectNoNote(form);
  });

  it('shows no note for a main Category named "Loan payment"', async () => {
    const main = testCategory({
      id: 'cat-own-main-loan' as CategoryId,
      name: 'Loan payment',
      kind: 'expense',
      sortOrder: 90,
    });
    const app = openApp('/entries/new', [...WITH_LOAN, ...categorySeed([main])]);
    const form = await entryForm();
    await pickFound(app.user, form, 'Category', 'loan payment', 'Loan payment');
    expect(choice(form).chosen()).toEqual(['Loan payment']);
    await within(form).findByRole('combobox', { name: 'Loan' });
    expectNoNote(form);
  });
});
