/**
 * When Business Costs is still offered and saved: stored with the Loan, or with an active business
 * Book (R22, #987). Today is 2 January 2027.
 */
import type { CategoryId } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { BUSINESS, inMore, pickInMore } from './helpers/business-costs';
import { type App, choice, onToday, WITH_STUDIO } from './helpers/category-picker';
import {
  chooseBusiness,
  editor,
  EDITORS,
  forgiveAsExpense,
  LENT,
  LONE,
  type LoanForm,
  NONE_FOR_PAYMENTS,
  openLoan,
  PAYMENTS,
  sent,
} from './helpers/lone-business-costs';
import { INTEREST_UNDER } from './helpers/main-category-only';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
onToday();

const EDIT = '/plan/loans/l1/edit';
const ID = BUSINESS as CategoryId;

const STORED = [
  { ...EDITORS[0], column: 'counted_category_id', over: { countedCategoryId: ID } },
  { ...EDITORS[1], column: 'interest_category_id', over: { interestCategoryId: ID } },
];
type Stored = (typeof STORED)[number];

const storedLoan = (app: App, column: string) =>
  app.query(`SELECT name, ${column} AS category_id FROM loans`);

/** Adds " B" to the name, saves, and opens the Loan again after a Reload. */
async function renameAndReload(app: App, form: HTMLElement, column: string) {
  await app.user.type(within(form).getByLabelText('Loan name'), ' B');
  await sent(app, form, 'Save');
  await waitFor(async () => {
    expect(await storedLoan(app, column)).toEqual([
      { name: 'Loan to Sam B', category_id: BUSINESS },
    ]);
  });
  app.reload(EDIT);
  return editor();
}

const PURCHASE_WAY = /Straight to a purchase/;
const ACCOUNT_WAY = /Into one of my accounts/;
/** The answer under which the field `label` shows. */
const ownWay = (label: string) => (label === INTEREST_UNDER ? ACCOUNT_WAY : PURCHASE_WAY);

/** Answers "Where did the money go?" with the other way and then with the Loan's own again. */
async function thereAndBack(app: App, form: HTMLElement, label: string) {
  const other = label === INTEREST_UNDER ? PURCHASE_WAY : ACCOUNT_WAY;
  await app.user.click(within(form).getByRole('radio', { name: other }));
  await app.user.click(within(form).getByRole('radio', { name: ownWay(label) }));
}

/** A change of Lent or Borrowed clears the Category; back to Borrowed, the Loan's own way again. */
async function clearBySide(app: App, form: HTMLElement, label: string) {
  await app.user.click(within(form).getByRole('radio', { name: 'Lent' }));
  await app.user.click(within(form).getByRole('radio', { name: 'Borrowed' }));
  await app.user.click(within(form).getByRole('radio', { name: ownWay(label) }));
}

async function openStored(
  { loan, over, label }: Stored,
  ...first: Parameters<typeof openLoan>[2][]
) {
  const app = openLoan(EDIT, { ...loan, ...over }, ...first);
  const form = await editor();
  await within(form).findByRole('searchbox', { name: 'Search categories' });
  expect(choice(form, label).chosen()).toEqual(['Business Costs']);
  return { app, form };
}

describe.each(STORED)('$form stored with Business Costs, the only one left', (row) => {
  it('keeps it when the name is changed, also after a Reload (R22)', async () => {
    const { app, form } = await openStored(row, LONE);
    expect(within(form).queryByText(NONE_FOR_PAYMENTS)).toBeNull();
    const again = await renameAndReload(app, form, row.column);
    expect(choice(again, row.label).chosen()).toEqual(['Business Costs']);
  });

  it('still offers it after it was cleared, and saves it (R22)', async () => {
    const { app, form } = await openStored(row, LONE);
    await clearBySide(app, form, row.label);
    expect(choice(form, row.label).chosen()).toEqual([]);
    expect(choice(form, row.label).shown()).toEqual(['Business Costs']);
    expect(within(form).queryByText(NONE_FOR_PAYMENTS)).toBeNull();
    await chooseBusiness(app, form, row.label);
    const again = await renameAndReload(app, form, row.column);
    expect(choice(again, row.label).chosen()).toEqual(['Business Costs']);
  });
});

describe.each(STORED)('$form stored with Business Costs, the others active', (row) => {
  it('still offers it after another pick and "Where did the money go?" there and back (R22)', async () => {
    const { app, form } = await openStored(row);
    await app.user.click(choice(form, row.label).button('Health'));
    expect(choice(form, row.label).chosen()).toEqual(['Health']);
    await thereAndBack(app, form, row.label);
    expect(choice(form, row.label).chosen()).not.toContain('Business Costs');
    expect(await inMore(app.user, form)).toContain('Business Costs');
    await pickInMore(app.user, form, 'Business Costs');
    expect(choice(form, row.label).chosen()).toEqual(['Business Costs']);
    const again = await renameAndReload(app, form, row.column);
    expect(choice(again, row.label).chosen()).toEqual(['Business Costs']);
  });
});

// The interest Category only: it is the one a second press clears.
describe.each(STORED.slice(1))('$form stored with Business Costs, pressed again', (row) => {
  it('is cleared and still offered (R22)', async () => {
    const { app, form } = await openStored(row, LONE);
    await app.user.click(choice(form, row.label).button('Business Costs'));
    expect(choice(form, row.label).chosen()).toEqual([]);
    expect(choice(form, row.label).shown()).toEqual(['Business Costs']);
    expect(within(form).queryByText(NONE_FOR_PAYMENTS)).toBeNull();
  });
});

interface Offered extends LoanForm {
  submit: string;
  /** The stored Category, as the one row of this query. */
  sql: string;
  /** What a person sees after a Reload. */
  reloaded: (app: App) => Promise<void>;
}

const ADDED = "SELECT category_id, subcategory_id FROM entries WHERE loan_id = 'l1' AND id <> 'p1'";

const shownInEditor = (label: string) => async (app: App) => {
  app.reload(EDIT);
  const form = await editor();
  await within(form).findByRole('searchbox', { name: 'Search categories' });
  expect(choice(form, label).chosen()).toEqual(['Business Costs']);
};

const OFFERED: readonly Offered[] = [
  ...STORED.map((row) => ({
    ...row,
    submit: 'Save',
    sql: `SELECT ${row.column} AS category_id FROM loans`,
    reloaded: shownInEditor(row.label),
  })),
  ...PAYMENTS.map((row) => ({ ...row, sql: ADDED, reloaded: shownInEditor(row.label) })),
  {
    form: 'Forgive with "Count as expense"',
    path: '/plan/loans/l1',
    label: 'Category',
    loan: LENT,
    open: forgiveAsExpense,
    submit: 'Forgive remaining',
    sql: ADDED,
    reloaded: async (app) => {
      app.reload('/entries');
      const tick = await screen.findByRole('checkbox', { name: 'Select Forgiven: Loan to Sam' });
      expect(tick.parentElement).toHaveTextContent('No account · Business Costs');
    },
  },
];

describe.each(OFFERED)('$form with the Book Studio', (row) => {
  it('offers Business Costs, stores it and keeps it after a Reload (R22)', async () => {
    const app = openLoan(row.path, row.loan, LONE, ...WITH_STUDIO);
    const form = await row.open(app);
    await chooseBusiness(app, form, row.label);
    expect(choice(form, row.label).shown()).toEqual(['Business Costs']);
    await sent(app, form, row.submit);
    const stored = [
      row.sql === ADDED
        ? { category_id: BUSINESS, subcategory_id: null }
        : { category_id: BUSINESS },
    ];
    await waitFor(async () => {
      expect(await app.query(row.sql)).toEqual(stored);
    });
    await row.reloaded(app);
    expect(await app.query(row.sql)).toEqual(stored);
  });
});
