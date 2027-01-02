/** Forgive keeps only the main Category with the forgiven Entry (R12, R18, #987). */
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { INCOME_FIRST } from './helpers/business-costs';
import { type App, choice, onToday, openApp } from './helpers/category-picker';
import {
  dialog,
  expectPicked,
  keptLine,
  personWith,
  pickFound,
  samLoan,
} from './helpers/main-category-only';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

onToday();

const FORGIVE = 'Forgive remaining';

async function openForgive(direction: 'borrowed' | 'lent', count: string) {
  const app = openApp('/plan/loans/l1', personWith(samLoan(direction)));
  await app.user.click(await screen.findByRole('button', { name: FORGIVE }));
  const form = await dialog(FORGIVE);
  await within(form).findByRole('radio', { name: "Don't count it" });
  expect(within(form).queryByRole('searchbox', { name: 'Search categories' })).toBeNull();
  await app.user.click(within(form).getByRole('radio', { name: count }));
  await within(form).findByRole('searchbox', { name: 'Search categories' });
  return { app, form };
}

const forgiven = (app: App) =>
  app.query("SELECT category_id, subcategory_id FROM entries WHERE loan_id = 'l1' AND id <> 'p1'");

async function forgive(app: App, form: HTMLElement) {
  await app.user.click(within(form).getByRole('button', { name: FORGIVE }));
  await waitFor(() => {
    expect(screen.queryByRole('dialog', { name: FORGIVE })).toBeNull();
  });
}

const sides = [
  {
    side: 'lent' as const,
    count: 'Count as expense',
    text: 'mortgage',
    match: 'Mortgage payment, in Housing',
    main: 'Housing',
    sub: 'Mortgage payment',
    mainId: 'cat-housing',
    other: 'Other Expense',
    otherId: 'cat-other-expense',
  },
  {
    side: 'borrowed' as const,
    count: 'Count as income',
    text: 'overtime',
    match: 'Overtime, in Salary',
    main: 'Salary',
    sub: 'Overtime',
    mainId: 'cat-salary',
    other: 'Other Income',
    otherId: 'cat-other-income',
  },
];

it('"Count as income" offers the Income Categories only (R13)', async () => {
  const { form } = await openForgive('borrowed', 'Count as income');
  expect(choice(form).shown()).toEqual(INCOME_FIRST);
});

describe.each(sides)('Forgive a $side Loan with "$count"', (one) => {
  it('a Subcategory found stores its main Category, also after a Reload (R18)', async () => {
    const { app, form } = await openForgive(one.side, one.count);
    await pickFound(app.user, form, 'Category', one.text, one.match);
    expectPicked(form, 'Category', one.main, one.sub);
    await forgive(app, form);
    const stored = [{ category_id: one.mainId, subcategory_id: null }];
    expect(await forgiven(app)).toEqual(stored);
    app.reload();
    expect(await screen.findByText('2 entries')).toBeVisible();
    expect(await forgiven(app)).toEqual(stored);
  });

  it('"Not sure" names the other Category and stores it (R12)', async () => {
    const { app, form } = await openForgive(one.side, one.count);
    const name = `Not sure, use ${one.other}`;
    await pickFound(app.user, form, 'Category', one.text, name);
    expect(choice(form).chosen()).toEqual([one.other]);
    expect(keptLine(form)).toBeNull();
    await forgive(app, form);
    expect(await forgiven(app)).toEqual([{ category_id: one.otherId, subcategory_id: null }]);
  });

  it('"Don\'t count it" after a pick stores no Category', async () => {
    const { app, form } = await openForgive(one.side, one.count);
    await pickFound(app.user, form, 'Category', one.text, one.match);
    await app.user.click(within(form).getByRole('radio', { name: "Don't count it" }));
    expect(within(form).queryByRole('searchbox', { name: 'Search categories' })).toBeNull();
    await forgive(app, form);
    expect(await forgiven(app)).toEqual([{ category_id: null, subcategory_id: null }]);
  });
});
