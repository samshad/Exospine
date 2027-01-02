/** "Not sure" typed, once in each place that ends its result with that row (#967, R8, R12). */
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import type { GoalId } from '@/domain';
import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import {
  choice,
  entryForm,
  FULL_PERSON,
  onToday,
  openApp,
  openBulkCategory,
  openMore,
  used,
} from './helpers/category-picker';
import { rowsIn } from './helpers/entry-category-save';
import { dialog, INTEREST_UNDER, personWith, samLoan } from './helpers/main-category-only';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
onToday();

const SEARCH = { name: 'Search categories' };
const NONE = 'No categories found';

/** Types "not sure" into one Category choice and expects its one row, not counted. */
async function expectOnlyRow(
  user: ReturnType<typeof openApp>['user'],
  place: HTMLElement,
  row: string,
  label = 'Category',
) {
  const category = choice(place, label);
  await user.type(category.field(), 'not sure');

  expect(category.shown()).toEqual([row]);
  expect(category.status()).toBe(NONE);
}

describe('"Not sure" typed shows its row once, not counted (R8, R12)', () => {
  it('in the bulk change of the Category', async () => {
    const app = openApp('/entries', [...FULL_PERSON, ...used('cat-groceries', 1)]);
    const form = await openBulkCategory(app.user, 'Used cat-groceries 0');

    await expectOnlyRow(app.user, form, 'Not sure');
  });

  it('in the Loan editor', async () => {
    const app = openApp('/plan/loans/new', FULL_PERSON);
    const form = await dialog('New loan');
    await within(form).findByRole('searchbox', SEARCH);
    await app.user.click(within(form).getByRole('radio', { name: 'Borrowed' }));
    await app.user.click(within(form).getByRole('radio', { name: /Straight to a purchase/ }));

    await expectOnlyRow(app.user, form, 'Not sure, use Other Expense');
  });

  it('in a payment with interest', async () => {
    const app = openApp('/plan/loans/l1', personWith(samLoan('borrowed')));
    await app.user.click(await screen.findByRole('button', { name: 'Record Payment' }));
    const form = await dialog('Pay loan');
    await app.user.type(await within(form).findByLabelText('Amount'), '50');
    await app.user.type(
      await within(form).findByLabelText('Interest or fees in this payment'),
      '5',
    );
    await within(form).findByRole('searchbox', SEARCH);

    await expectOnlyRow(app.user, form, 'Not sure, use Other Expense', INTEREST_UNDER);
  });

  it('in Forgive', async () => {
    const app = openApp('/plan/loans/l1', personWith(samLoan('lent')));
    await app.user.click(await screen.findByRole('button', { name: 'Forgive remaining' }));
    const form = await dialog('Forgive remaining');
    await app.user.click(await within(form).findByRole('radio', { name: 'Count as expense' }));
    await within(form).findByRole('searchbox', SEARCH);

    await expectOnlyRow(app.user, form, 'Not sure, use Other Expense');
  });

  it('in the recurring contribution', async () => {
    const goal = goalStatement(testGoal({ id: 'g1' as GoalId, name: 'Trip' }));
    const app = openApp('/plan/goals/g1', personWith([goal]));
    await app.user.click(await screen.findByRole('button', { name: 'Recurring contribution' }));
    const form = await dialog('Recurring contribution');
    await app.user.click(await within(form).findByRole('radio', { name: 'Income' }));
    await within(form).findByRole('searchbox', SEARCH);

    await expectOnlyRow(app.user, form, 'Not sure, use Other Income');
  });

  it('in the search of "More" in the Entry form', async () => {
    const app = openApp('/entries/new', FULL_PERSON);
    const more = await openMore(app.user, await entryForm());
    await app.user.type(within(more).getByRole('searchbox', SEARCH), 'not sure');

    expect(rowsIn(more)).toEqual(['Not sure']);
    expect(within(more).getByRole('status').textContent).toBe(NONE);
  });
});
