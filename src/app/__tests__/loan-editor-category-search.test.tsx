/** The two Category fields of the Loan editor keep only the main Category (R18, #987). */
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import {
  type App,
  choice,
  FULL_PERSON,
  onToday,
  openApp,
  openMore,
} from './helpers/category-picker';
import {
  dialog,
  expectPicked,
  expectShown,
  INTEREST_UNDER,
  keptLine,
  keptOnly,
  pickFound,
} from './helpers/main-category-only';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

onToday();

const MORTGAGE = 'Mortgage payment, in Housing';
const PURCHASE = /Straight to a purchase/;
const ACCOUNT = /Into one of my accounts/;

/** A new Borrowed Loan, whose payments are an Expense. */
async function newBorrowed(way: RegExp) {
  const app = openApp('/plan/loans/new', FULL_PERSON, '/plan/loans');
  const form = await dialog('New loan');
  await within(form).findByRole('searchbox', { name: 'Search categories' });
  await app.user.click(within(form).getByRole('radio', { name: 'Borrowed' }));
  await app.user.click(within(form).getByRole('radio', { name: way }));
  return { app, form };
}

async function saveAndReload(app: App, form: HTMLElement) {
  await app.user.type(within(form).getByLabelText('Loan name'), 'Sofa');
  await app.user.type(within(form).getByLabelText('Loan amount'), '100');
  await app.user.click(within(form).getByRole('button', { name: 'Save' }));
  await waitFor(() => {
    expect(screen.queryByRole('dialog', { name: 'New loan' })).toBeNull();
  });
  const rows = await app.query(
    'SELECT id, counted_category_id AS counted, interest_category_id AS interest FROM loans',
  );
  app.reload(`/plan/loans/${String(rows[0]?.id)}/edit`);
  const edit = await dialog('Edit loan');
  await within(edit).findByRole('searchbox', { name: 'Search categories' });
  return { rows, edit };
}

const fields = [
  {
    field: 'counted',
    way: PURCHASE,
    label: 'Category',
    chooseAccount: false,
    stored: { counted: 'cat-housing', interest: null },
  },
  {
    field: 'interest',
    way: ACCOUNT,
    label: INTEREST_UNDER,
    chooseAccount: true,
    stored: { counted: null, interest: 'cat-housing' },
  },
];

describe.each(fields)('the $field Category of the Loan editor', (one) => {
  const open = async () => {
    const opened = await newBorrowed(one.way);
    if (one.chooseAccount) {
      await opened.app.user.click(within(opened.form).getByRole('combobox', { name: 'Account' }));
      await opened.app.user.click(await screen.findByRole('option', { name: /Cash/ }));
    }
    return opened;
  };

  it('a Subcategory found picks its main Category and shows the line until the next change (R18)', async () => {
    const { app, form } = await open();
    await pickFound(app.user, form, one.label, 'mortgage', MORTGAGE);
    expectPicked(form, one.label, 'Housing', 'Mortgage payment');
    await app.user.click(choice(form, one.label).button('Health'));
    expect(choice(form, one.label).chosen()).toEqual(['Health']);
    expect(keptLine(form)).toBeNull();
  });

  it('stores the main Category and shows it after a Reload, without the line (R18)', async () => {
    const { app, form } = await open();
    await pickFound(app.user, form, one.label, 'mortgage', MORTGAGE);
    const { rows, edit } = await saveAndReload(app, form);
    expect(rows).toMatchObject([one.stored]);
    expectShown(edit, one.label, 'Housing');
  });

  it('a Subcategory found in "More" does the same (R15, R18)', async () => {
    const { app, form } = await open();
    const more = await openMore(app.user, form);
    await app.user.type(within(more).getByRole('searchbox'), 'mortgage');
    await app.user.click(within(more).getByRole('button', { name: MORTGAGE }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Category' })).toBeNull();
    });
    expect(choice(form, one.label).chosen()).toEqual(['Housing']);
    expect(within(form).getByText(keptOnly('Housing', 'Mortgage payment'))).toBeVisible();
  });
});

it('a pick in one Category field leaves the other one alone (R18)', async () => {
  const { app, form } = await newBorrowed(PURCHASE);
  await pickFound(app.user, form, 'Category', 'mortgage', MORTGAGE);
  await app.user.click(within(form).getByRole('radio', { name: ACCOUNT }));
  expect(choice(form, INTEREST_UNDER).chosen()).toEqual([]);
  expect(keptLine(form)).toBeNull();
  await pickFound(app.user, form, INTEREST_UNDER, 'parking', 'Parking, in Car');
  expectPicked(form, INTEREST_UNDER, 'Car', 'Parking');
  await app.user.click(within(form).getByRole('radio', { name: PURCHASE }));
  expect(choice(form, 'Category').chosen()).not.toContain('Car');
  expect(keptLine(form)).toBeNull();
});

it('Back asks after a pick, and not after text typed in the search alone (R18)', async () => {
  const app = openApp('/plan/loans/new', FULL_PERSON, '/plan/loans');
  const open = async () => {
    const form = await dialog('New loan');
    await within(form).findByRole('searchbox', { name: 'Search categories' });
    return form;
  };
  await app.user.type(choice(await open(), INTEREST_UNDER).field(), 'overt');
  await app.back();
  await waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  expect(app.path()).toBe('/plan/loans');
  await app.go('/plan/loans/new');
  await pickFound(app.user, await open(), INTEREST_UNDER, 'overt', 'Overtime, in Salary');
  await app.back();
  expect(await dialog('Discard changes?')).toBeVisible();
});
