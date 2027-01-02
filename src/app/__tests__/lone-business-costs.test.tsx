/**
 * Business Costs is the only Expense Category left and there is no business Book: Forgive, the Loan
 * editor and the payment say there is no Category (R22, #987). Today is 2 January 2027.
 */
import type { CategoryId } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { BUSINESS } from './helpers/business-costs';
import { choice, onToday } from './helpers/category-picker';
import {
  addedRows,
  EDITORS,
  forgiveAsExpense,
  INTEREST_FIELD,
  LENT,
  LONE,
  NONE_FOR_FORGIVE,
  NONE_FOR_PAYMENTS,
  openLoan,
  PAYMENTS,
  press,
  sent,
  WITH_PETS,
} from './helpers/lone-business-costs';
import { dialog, INTEREST_UNDER } from './helpers/main-category-only';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
onToday();

const search = { name: 'Search categories' };
const businessChip = { name: 'Business Costs' };
/** Long enough for a write to arrive, to show that none comes. */
const pause = () => new Promise((done) => setTimeout(done, 500));

describe('Forgive with "Count as expense"', () => {
  it('says "Add an Expense category first", stores nothing, and "Don\'t count it" still forgives (R22)', async () => {
    const app = openLoan('/plan/loans/l1', LENT, LONE);
    const form = await forgiveAsExpense(app);
    expect(await within(form).findByText(NONE_FOR_FORGIVE)).toBeVisible();
    expect(within(form).queryByRole('button', businessChip)).toBeNull();
    await press(app, form, 'Forgive remaining');
    await pause();
    expect(await addedRows(app)).toEqual([]);
    await app.user.click(within(form).getByRole('radio', { name: "Don't count it" }));
    await sent(app, form, 'Forgive remaining');
    await waitFor(async () => {
      expect(await addedRows(app)).toMatchObject([{ category_id: null, subcategory_id: null }]);
    });
  });

  it('with Pets active too offers Pets and does not say it (R22)', async () => {
    const app = openLoan('/plan/loans/l1', LENT, WITH_PETS);
    const form = await forgiveAsExpense(app);
    await within(form).findByRole('searchbox', search);
    expect(choice(form).shown()).toEqual(['Pets']);
    expect(within(form).queryByText(NONE_FOR_FORGIVE)).toBeNull();
  });
});

const NEW_LOAN = [
  { way: /Straight to a purchase/, label: 'Category' },
  { way: /Into one of my accounts/, label: INTEREST_UNDER },
];

async function newBorrowed(way: RegExp, seed: typeof LONE) {
  const app = openLoan('/plan/loans/new', LENT, seed);
  const form = await dialog('New loan');
  await app.user.click(await within(form).findByRole('radio', { name: 'Borrowed' }));
  await app.user.click(within(form).getByRole('radio', { name: way }));
  return form;
}

describe.each(NEW_LOAN)('a new Loan, the "$label" field', ({ way, label }) => {
  it('says there is no category for these payments (R22)', async () => {
    const form = await newBorrowed(way, LONE);
    expect(await within(form).findByText(NONE_FOR_PAYMENTS)).toBeVisible();
    expect(within(form).queryByRole('button', businessChip)).toBeNull();
  });

  it('with Pets active too offers Pets and does not say it (R22)', async () => {
    const form = await newBorrowed(way, WITH_PETS);
    await within(form).findByRole('searchbox', search);
    expect(choice(form, label).shown()).toEqual(['Pets']);
    expect(within(form).queryByText(NONE_FOR_PAYMENTS)).toBeNull();
  });
});

describe('Save on a new Borrowed Loan with none', () => {
  it('stores nothing "Straight to a purchase", and stores it into Cash without a Category (R22)', async () => {
    const app = openLoan('/plan/loans/new', LENT, LONE);
    const form = await dialog('New loan');
    const added = () =>
      app.query(
        `SELECT name, counted_category_id, interest_category_id FROM loans WHERE id <> 'l1'`,
      );
    await app.user.type(await within(form).findByLabelText('Loan name'), 'Bike');
    await app.user.type(within(form).getByLabelText('Loan amount'), '100');
    await app.user.click(within(form).getByRole('radio', { name: 'Borrowed' }));
    await app.user.click(within(form).getByRole('radio', { name: /Straight to a purchase/ }));
    expect(await within(form).findByText(NONE_FOR_PAYMENTS)).toBeVisible();
    await press(app, form, 'Save');
    await pause();
    expect(await added()).toEqual([]);
    await app.user.click(within(form).getByRole('radio', { name: /Into one of my accounts/ }));
    await app.user.click(within(form).getByRole('combobox', { name: 'Account' }));
    await app.user.click(await screen.findByRole('option', { name: /^Cash/ }));
    await press(app, form, 'Save');
    await waitFor(async () => {
      expect(await added()).toEqual([
        { name: 'Bike', counted_category_id: null, interest_category_id: null },
      ]);
    });
  });
});

describe.each(EDITORS)('$form of a stored Loan with none', ({ path, label, loan, open }) => {
  it('says there is no category for these payments (R22)', async () => {
    const form = await open(openLoan(path, loan, LONE));
    expect(await within(form).findByText(NONE_FOR_PAYMENTS)).toBeVisible();
    expect(within(form).queryByRole('button', businessChip)).toBeNull();
  });

  it('with Pets active too offers Pets and does not say it (R22)', async () => {
    const form = await open(openLoan(path, loan, WITH_PETS));
    await within(form).findByRole('searchbox', search);
    expect(choice(form, label).shown()).toEqual(['Pets']);
    expect(within(form).queryByText(NONE_FOR_PAYMENTS)).toBeNull();
  });
});

describe.each(PAYMENTS)('$form', ({ path, label, loan, open, submit }) => {
  it('with interest says there is no category; without interest it is stored (R22)', async () => {
    const app = openLoan(path, loan, LONE);
    const form = await open(app);
    expect(await within(form).findByText(NONE_FOR_PAYMENTS)).toBeVisible();
    expect(within(form).queryByRole('button', businessChip)).toBeNull();
    await press(app, form, submit);
    await pause();
    expect(await addedRows(app)).toEqual([]);
    await app.user.clear(within(form).getByLabelText(INTEREST_FIELD));
    await waitFor(() => {
      expect(screen.queryByText(NONE_FOR_PAYMENTS)).toBeNull();
    });
    await sent(app, form, submit);
    await waitFor(async () => {
      expect(await addedRows(app)).toEqual([
        { category_id: null, subcategory_id: null, amount: 5000 },
      ]);
    });
  });

  it('with Pets active too offers Pets and does not say it (R22)', async () => {
    const app = openLoan(path, loan, WITH_PETS);
    const form = await open(app);
    await within(form).findByRole('searchbox', search);
    expect(choice(form, label).shown()).toEqual(['Pets']);
    expect(within(form).queryByText(NONE_FOR_PAYMENTS)).toBeNull();
  });

  it('of a Loan stored with Business Costs is stored with it and says nothing (R22)', async () => {
    const app = openLoan(path, { ...loan, interestCategoryId: BUSINESS as CategoryId }, LONE);
    // No picker here: the Loan has its interest Category. The interest is typed by now.
    const form = await open(app);
    expect(within(form).queryByText(NONE_FOR_PAYMENTS)).toBeNull();
    await sent(app, form, submit);
    await waitFor(async () => {
      expect(await addedRows(app)).toEqual([
        { category_id: BUSINESS, subcategory_id: null, amount: 5000 },
      ]);
    });
  });
});
