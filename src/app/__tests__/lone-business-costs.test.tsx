/**
 * Business Costs is the only Expense Category left and there is no business Book: Forgive, the Loan
 * editor and the payment say there is no Category (R22, #987). Today is 2 January 2027.
 */
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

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
});
