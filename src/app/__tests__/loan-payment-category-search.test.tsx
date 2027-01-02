/** The interest Category of a payment keeps only the main Category (R18, #987). */
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { type App, choice, onToday, openApp, used } from './helpers/category-picker';
import { openKeptApp } from './helpers/kept-app';
import {
  dialog,
  expectPicked,
  expectShown,
  FIRST_EXPENSES,
  INTEREST_UNDER,
  personWith,
  pickFound,
  samLoan,
} from './helpers/main-category-only';
import { ONBOARDED } from './helpers/render-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

onToday();

const COUNT_READ = 'AS recent';
const INTEREST = 'Interest or fees in this payment';

const payments = (app: App) =>
  app.query(
    "SELECT id, category_id, subcategory_id FROM entries WHERE loan_id = 'l1' AND kind = 'loan-payment'",
  );
const STORED = { category_id: 'cat-housing', subcategory_id: null };

async function typePayment(app: App, form: HTMLElement) {
  await app.user.type(within(form).getByLabelText('Amount'), '50');
  await app.user.type(await within(form).findByLabelText(INTEREST), '5');
  await within(form).findByRole('searchbox', { name: 'Search categories' });
  await pickFound(app.user, form, INTEREST_UNDER, 'mortgage', 'Mortgage payment, in Housing');
  expectPicked(form, INTEREST_UNDER, 'Housing', 'Mortgage payment');
}

/** After a Reload: the Loan shows the interest Category of its payment. */
async function expectReloaded(app: App) {
  await waitFor(async () => {
    expect(await payments(app)).toMatchObject([STORED]);
  });
  app.reload('/plan/loans/l1/edit');
  const edit = await dialog('Edit loan');
  await within(edit).findByRole('searchbox', { name: 'Search categories' });
  expectShown(edit, INTEREST_UNDER, 'Housing');
}

describe('a payment with interest', () => {
  it('from the Loan page is stored with the main Category and no Subcategory (R18)', async () => {
    const app = openApp('/plan/loans/l1', personWith(samLoan('borrowed')));
    await app.user.click(await screen.findByRole('button', { name: 'Record Payment' }));
    const form = await dialog('Pay loan');
    await within(form).findByLabelText('Amount');
    await typePayment(app, form);
    await app.user.click(within(form).getByRole('button', { name: 'Pay' }));
    await expectReloaded(app);
  });

  it('from the Loan section of the Entry form is stored the same way (R18)', async () => {
    const app = openApp('/entries/new', personWith(samLoan('borrowed')));
    const form = await dialog('New entry');
    await app.user.type(await within(form).findByLabelText('Amount'), '50');
    await app.user.click(await within(form).findByRole('combobox', { name: 'Loan' }));
    await app.user.click(await screen.findByRole('option', { name: 'Loan to Sam' }));
    await app.user.clear(within(form).getByLabelText('Amount'));
    await typePayment(app, form);
    await app.user.click(within(form).getByRole('button', { name: 'Save' }));
    await expectReloaded(app);
  });
});

/** The Loan page over storage that a test can slow or break; Pets were used, so a count shows them. */
async function loanPage(direction: 'borrowed' | 'lent') {
  const seed = personWith(samLoan(direction), used('cat-pets', 3)).slice(ONBOARDED.length);
  const app = await openKeptApp('/plan/loans/l1', seed);
  await screen.findByRole('button', { name: 'Record Payment' });
  await app.settle();
  return app;
}

async function openPayment(app: Awaited<ReturnType<typeof loanPage>>) {
  await app.user.click(screen.getByRole('button', { name: 'Record Payment' }));
  return dialog('Pay loan');
}

async function interestChoices(
  app: Awaited<ReturnType<typeof loanPage>>,
  form: HTMLElement,
): Promise<(string | null)[]> {
  await app.user.type(await within(form).findByLabelText('Amount'), '50');
  await app.user.type(within(form).getByLabelText(INTEREST), '5');
  await within(form).findByRole('searchbox', { name: 'Search categories' });
  return choice(form, INTEREST_UNDER).shown();
}

describe('the payment dialog and the count of use', () => {
  it('shows no fields while the count is held, and the counted choices after it (R13)', async () => {
    const app = await loanPage('borrowed');
    app.slowReads(COUNT_READ, 1500);
    const form = await openPayment(app);
    await app.settle();
    expect(within(form).queryByLabelText('Amount')).toBeNull();
    await within(form).findByLabelText('Amount', undefined, { timeout: 10000 });
    expect(await interestChoices(app, form)).toContain('Pets');
  });

  it('after a failed count shows the choices in the order of the list (R13)', async () => {
    const app = await loanPage('borrowed');
    app.failNext(1000, COUNT_READ);
    const form = await openPayment(app);
    await within(form).findByLabelText('Amount', undefined, { timeout: 10000 });
    expect(await interestChoices(app, form)).toEqual(FIRST_EXPENSES);
  });

  it.each([
    ['lent' as const, 'Lend more'],
    ['borrowed' as const, 'Borrow more'],
  ])('a %s Loan: "%s" has no Category and saves while the count is held', async (side, name) => {
    const app = await loanPage(side);
    app.slowReads(COUNT_READ, 60000);
    await app.user.click(screen.getByRole('button', { name }));
    const form = await dialog(name);
    await app.user.type(await within(form).findByLabelText('Amount'), '20');
    expect(within(form).queryByRole('searchbox', { name: 'Search categories' })).toBeNull();
    await app.user.click(within(form).getByRole('button', { name }));
    await waitFor(async () => {
      const rows = await app.query<{ amount: number }>(
        "SELECT amount FROM entries WHERE loan_id = 'l1' AND amount = 2000",
      );
      expect(rows).toHaveLength(1);
    });
  });
});
