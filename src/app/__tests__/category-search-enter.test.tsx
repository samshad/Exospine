/**
 * Enter in the search of a form that could be saved does not save it (R10, #987). Today is
 * 2 January 2027.
 */
import type { Statement } from '@/db';
import { entrySeed, testEntry } from '@/db/testing';
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import type { CategoryId, EntryId, GoalId } from '@/domain';
import { act, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { type App, choice, onToday, openApp } from './helpers/category-picker';
import { dialog, INTEREST_UNDER, personWith, samLoan } from './helpers/main-category-only';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
onToday();

const SEARCH = { name: 'Search categories' };

const searchIn = async (form: HTMLElement) => {
  await within(form).findByRole('searchbox', SEARCH);
  return form;
};

const stored = (category: string) => ({ category_id: category, subcategory_id: null });

interface Form {
  form: string;
  path: string;
  seed: readonly Statement[];
  /** Opens the form and fills it until only the button is missing. */
  ready: (app: App) => Promise<HTMLElement>;
  label: string;
  /** The Category picked for saving, which is not the one the typed text matches. */
  picked: string;
  text: string;
  match: string;
  button: string;
  /** The rows that saving changes or adds. */
  rows: string;
  before: readonly object[];
  after: readonly object[];
}

const FORMS: readonly Form[] = [
  {
    form: 'bulk change',
    path: '/entries',
    seed: personWith(
      entrySeed([
        testEntry({
          id: 'a' as EntryId,
          title: 'Costco run',
          categoryId: 'cat-groceries' as CategoryId,
        }),
      ]),
    ),
    ready: async (app) => {
      await app.user.click(await screen.findByRole('checkbox', { name: 'Select Costco run' }));
      await app.user.click(screen.getByRole('button', { name: 'Category' }));
      const form = await searchIn(await dialog('Change category · 1 of 1'));
      await app.user.click(choice(form).button('Health'));
      return form;
    },
    label: 'Category',
    picked: 'Health',
    text: 'mortgage',
    match: 'Mortgage payment, in Housing',
    button: 'Change',
    rows: 'SELECT category_id, subcategory_id FROM entries',
    before: [stored('cat-groceries')],
    after: [stored('cat-health')],
  },
  {
    form: 'Forgive with "Count as expense"',
    path: '/plan/loans/l1',
    seed: personWith(samLoan('lent')),
    ready: async (app) => {
      await app.user.click(await screen.findByRole('button', { name: 'Forgive remaining' }));
      const form = await dialog('Forgive remaining');
      await app.user.click(await within(form).findByRole('radio', { name: 'Count as expense' }));
      await searchIn(form);
      await app.user.click(choice(form).button('Health'));
      return form;
    },
    label: 'Category',
    picked: 'Health',
    text: 'mortgage',
    match: 'Mortgage payment, in Housing',
    button: 'Forgive remaining',
    rows: "SELECT category_id, subcategory_id FROM entries WHERE loan_id = 'l1' AND id <> 'p1'",
    before: [],
    after: [stored('cat-health')],
  },
  {
    form: 'a payment with interest',
    path: '/plan/loans/l1',
    seed: personWith(samLoan('borrowed')),
    ready: async (app) => {
      await app.user.click(await screen.findByRole('button', { name: 'Record Payment' }));
      const form = await dialog('Pay loan');
      await app.user.type(await within(form).findByLabelText('Amount'), '50');
      await app.user.type(within(form).getByLabelText('Interest or fees in this payment'), '5');
      await searchIn(form);
      await app.user.click(choice(form, INTEREST_UNDER).button('Health'));
      return form;
    },
    label: INTEREST_UNDER,
    picked: 'Health',
    text: 'mortgage',
    match: 'Mortgage payment, in Housing',
    button: 'Pay',
    rows: `SELECT category_id, subcategory_id FROM entries
      WHERE loan_id = 'l1' AND kind = 'loan-payment'`,
    before: [],
    after: [stored('cat-health')],
  },
  {
    form: 'the recurring contribution in Income mode',
    path: '/plan/goals/g1',
    seed: personWith([goalStatement(testGoal({ id: 'g1' as GoalId, name: 'Trip' }))]),
    ready: async (app) => {
      await app.user.click(await screen.findByRole('button', { name: 'Recurring contribution' }));
      const form = await dialog('Recurring contribution');
      await app.user.click(await within(form).findByRole('radio', { name: 'Income' }));
      await searchIn(form);
      await app.user.click(choice(form).button('Rental Income'));
      await app.user.type(within(form).getByLabelText('Amount per contribution'), '50');
      return form;
    },
    label: 'Category',
    picked: 'Rental Income',
    text: 'overtime',
    match: 'Overtime, in Salary',
    button: 'Save',
    rows: "SELECT category_id, subcategory_id FROM entries WHERE goal_id = 'g1'",
    before: [],
    // The first one, due today, and the next occurrence.
    after: [stored('cat-rental-income'), stored('cat-rental-income')],
  },
];

describe.each(FORMS)('$form, ready to save', (row) => {
  it('is not saved by Enter in the search, and is saved by its button (R10)', async () => {
    const app = openApp(row.path, row.seed);
    const form = await row.ready(app);
    const category = choice(form, row.label);
    expect(category.chosen()).toEqual([row.picked]);
    expect(await app.query(row.rows)).toEqual(row.before);

    await app.user.type(category.field(), `${row.text}{Enter}`);
    await act(() => new Promise<void>((done) => setTimeout(done, 500)));

    expect(form).toBeInTheDocument();
    expect(category.field()).toHaveValue(row.text);
    expect(category.shown()).toContain(row.match);
    expect(await app.query(row.rows)).toEqual(row.before);

    await app.user.click(within(form).getByRole('button', { name: row.button }));
    await waitFor(async () => {
      expect(await app.query(row.rows)).toEqual(row.after);
    });
  });
});
